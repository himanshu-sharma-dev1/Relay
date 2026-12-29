"""Shared preparation for browser, hosted projects and pinned agent runs."""

from dataclasses import dataclass

from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.builds.services import visible
from apps.investigations.providers import Unavailable

from . import handoffs, sources
from .access import history_for
from .agent_reads import read
from .contracts import PROMPTS
from .profiles import profile
from .registry import get_revision
from .runtime import stages
from .sources import check, digest


@dataclass
class Task:
    project: str
    watch: object
    data: dict
    label: str
    signature: str
    revision: object
    spans: list
    plan: dict | None = None


def inspect(ws, actor, body):
    project = body.get("project")
    check(isinstance(project, str) and project in PROMPTS, "Select a project.")
    rev = get_revision(ws, body["revision"]) if body.get("revision") else None
    check(not rev or rev.agent.project == project, "The selected version uses a different task.")
    check(project != "assistant" or rev, "Save a custom agent first.")
    watch, data, label, signature = sources.source(ws, project, body.get("key"), body.get("text"))
    if not rev:
        return Task(project, watch, data, label, signature, None, [])
    spans = []
    plan = None
    if body.get("plan") is not None:
        from .selection import resolve

        plan = resolve(ws, actor, rev, signature, body["plan"])
        check(
            not plan["partial"] or body.get("partial") is True,
            "Confirm use of partial evidence first.",
        )
    for tool in plan["tools"] if plan else rev.config["tools"]:
        step = read(ws, actor, rev, data, tool)
        check(
            step["status"] in ("ok", "empty") or plan and plan["partial"],
            "A selected read failed. Check the source and review tool access.",
        )
        spans.append(step)
    if plan:
        check(digest(data) == plan["data"], "Read results changed. Choose the tools again.")
    if body.get("previous"):
        check(
            project == "assistant"
            and type(body["previous"]) is int
            and 0 < body["previous"] < 2**63,
            "Choose a previous answer.",
        )
        prior = history_for(ws, actor).filter(pk=body["previous"]).first()
        check(
            prior and prior.report.get("agent", {}).get("id") == rev.id,
            "Choose a run from this version.",
        )
        data["previous_answer"] = prior.report["output"]
    return Task(project, watch, data, label, digest([signature, data]), rev, spans, plan)


def process_stages(ws, actor, task, body, guard=None, **options):
    rev = task.revision
    prompt = rev.prompt if rev else body.get("prompt", PROMPTS[task.project])
    check(
        isinstance(prompt, str) and prompt.strip() and len(prompt) <= 1200,
        "Use a prompt of up to 1,200 characters.",
    )
    judge = rev.config["judge"] if rev else body.get("judge") is True
    try:
        model, report = yield from stages(
            task.project,
            task.data,
            prompt,
            judge,
            config=rev.config if rev else profile(body),
            spans=task.spans,
            **options,
        )
    except Unavailable as exc:
        raise ValidationError({"detail": str(exc)}) from None
    if guard and not guard() or (task.watch and not visible(ws).filter(pk=task.watch.pk).exists()):
        raise PermissionDenied()
    if rev:
        report["agent"] = {
            "name": rev.agent.name,
            "version": rev.version,
            "id": rev.pk,
            "agent": rev.agent_id,
        }
        if task.project in ("support", "invoice"):
            report["source_digest"] = digest([task.project, task.data["text"]])
        if "references" in task.data:
            report["references"] = task.data["references"]
    if task.plan:
        report["selection"] = {
            "tools": task.plan["tools"],
            "events": task.plan["events"],
            "partial": task.plan["partial"],
        }
    retained = None
    if body.get("remember") is True:
        retained = {
            "text": task.data.get("text", ""),
            "key": body.get("key") or "",
            "context": task.data,
        }
    run = ws.project_runs.create(
        retained_input=retained,
        actor=actor,
        project=task.project,
        source=task.label,
        model=model,
        watch=task.watch,
        prompt=prompt,
        signature=task.signature,
        report=report,
    )
    if (
        task.project in ("support", "invoice")
        and task.label != "Manual input"
        and not task.label.startswith("Client · ")
    ):
        handoffs.monitor(ws, task.label)
    return run


def process(*args, **kwargs):
    stream = process_stages(*args, **kwargs)
    while True:
        try:
            next(stream)
        except StopIteration as result:
            return result.value
