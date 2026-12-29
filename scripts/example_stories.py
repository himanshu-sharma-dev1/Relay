"""Exercise the same application services and review states as the web console."""

from django.conf import settings
from django.db import transaction

from apps.projects import datasets, execution, replay, selection
from apps.verification.studio import store_suite
from apps.workspaces.models import Workspace
from apps.workspaces.personal import ACTOR
from scripts.example_data import Session, guard

QUESTION = "A parcel arrived damaged. What evidence do you need for PKG-104?"
DONE = "Installed practice conversations, comparisons and workflows"


def conversations(ws, session):
    agent = ws.custom_agents.get(name="Parcel support").published
    thread = session.inspected("dialogues", "send", revision=agent.id, text=QUESTION)
    session.inspected(
        "dialogues",
        "send",
        thread=thread["id"],
        text="I have a photo and the order ID. What is the reporting deadline for damage?",
        memory=1,
    )
    task = {
        "project": "assistant",
        "revision": agent.id,
        "text": "What is the damage reporting deadline for PKG-205?",
    }
    choice = selection.choose(ws, ACTOR, task)
    if choice["status"] != "ready":
        raise RuntimeError("Practice order reader failed.")
    inspected = execution.inspect(ws, ACTOR, {**task, "plan": choice["plan"]})
    execution.process(ws, ACTOR, inspected, {"remember": True})
    pipeline = ws.agent_pipelines.get(name="Draft and check a parcel reply")
    started = session.inspected(
        "pipelines", "start", "inspect", pipeline=pipeline.id, text=QUESTION
    )
    checkpoint = session.call("pipelines", "advance", id=started["id"], version=started["version"])
    if checkpoint["state"] != "review":
        raise RuntimeError("Missing pipeline checkpoint.")


def evaluations(ws, session):
    agent = ws.custom_agents.get(name="Fielddesk copilot")
    baseline = agent.versions.get(version=2)
    candidate = agent.versions.get(version=1)
    dataset = ws.evaluation_sets.get(name="Fielddesk routing")
    matrix = session.inspected(
        "experiments", "start", dataset=dataset.id, baseline=baseline.id, candidate=candidate.id
    )
    for step in range(4):
        matrix = session.call("experiments", "advance", id=matrix["id"], step=step)
    if not matrix["complete"] or matrix["regressions"] != 1:
        raise RuntimeError("Expected the example duplicate-charge regression.")
    prior, missed = [c["run"]["id"] for c in matrix["cells"][-2:]]
    for run, rating, note in [
        (
            prior,
            "good",
            "Billing requested the invoice reference and included the expected deadline.",
        ),
        (
            missed,
            "needs_work",
            "A billing request went to Dispatch. Ask for the invoice reference instead.",
        ),
    ]:
        session.call("traces", "review", run=run, rating=rating, note="Example label · " + note)
        session.call("assessments", "save", run=run)
        session.inspected("assessments", "judge", run=run, model=settings.RELAY_GEMINI_MODEL)
    session.inspected(
        "assessments", "judge", run=prior, other=missed, model=settings.RELAY_GEMINI_MODEL
    )
    splits = []
    for name, rows in [
        (
            "Validation · support",
            [
                ("The invoice has a duplicate payment. Who handles this?", "Billing"),
                ("This parcel arrived broken. Where do I send photos?", "Dispatch"),
            ],
        ),
        (
            "Holdout · support",
            [
                ("Our account was charged twice for the delivery. Can Billing check?", "Billing"),
                ("My package was damaged in transit. What is the deadline?", "Dispatch"),
            ],
        ),
    ]:
        sets = datasets.create(
            ws,
            {
                "project": "assistant",
                "name": name,
                "cases": [{"text": text, "expect": {"team": team}} for text, team in rows],
            },
        )
        splits.append(sets.pk)
    session.inspected(
        "optimizer", "generate", source=matrix["id"], validation=splits[0], holdout=splits[1]
    )


def node(key, kind, success="", failure="", **config):
    return {"key": key, "kind": kind, "next": success, "otherwise": failure, "config": config}


def automations(ws, session):
    revision = ws.custom_agents.get(name="Parcel support").published
    source = {"text": QUESTION, "reference": "PKG-104"}
    end = node("done", "finish", outcome="done")
    hold = node("hold", "finish", outcome="held")
    for name, key, nodes in [
        (
            "Check a parcel reply",
            "support-example",
            [
                node("source", "manual", "reply"),
                node("reply", "agent", "check", path="source.text", revision=revision.id),
                node("check", "evaluate", "done", "hold", from_step="reply"),
                hold,
                end,
            ],
        ),
        (
            "Review a dispatch before n8n",
            "dispatch-example",
            [
                node("source", "manual", "review"),
                node(
                    "review",
                    "review",
                    "dispatch",
                    "hold",
                    note="Confirm one synthetic job for the local n8n and CRM lab.",
                ),
                node("dispatch", "n8n", "verify", scenario="success"),
                node("verify", "receipt", "done"),
                hold,
                end,
            ],
        ),
    ]:
        edition = session.call("workflows", "save", name=name, nodes=nodes)
        preview = session.call("workflows", "preview", edition=edition["id"], input=source)
        run = session.call(
            "workflows",
            "start",
            edition=edition["id"],
            input=source,
            signature=preview["signature"],
            key=key,
        )
        if key == "support-example":
            session.inspected(
                "workflows", "generate", "inspect", run=run["id"], version=run["version"]
            )
        elif run["state"] != "review":
            raise RuntimeError("Sample dispatch must pause for review.")


@transaction.atomic
def install(home):
    guard(home)
    ws = Workspace.objects.get(source="engineering")
    if ws.events.filter(action=DONE).exists():
        return
    session = Session()
    store_suite(ws, ACTOR, {"name": "Fielddesk · receipt checks", "pack": replay.snapshot(ws)})
    for args in [
        {
            "question": "What happened to this invoice?",
            "case": ws.enquiry_set.get(external_id="FD-sample-4").id,
        },
        {"question": "Why did build #81.1 fail?", "mode": "hosted"},
    ]:
        session.call("assistant", None, **args)
    conversations(ws, session)
    automations(ws, session)
    evaluations(ws, session)
    ws.events.create(actor="Relay", action=DONE)
