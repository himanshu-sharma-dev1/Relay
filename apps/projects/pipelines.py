"""Manual chains of immutable agents. A paused handoff requires a person to continue."""

from datetime import timedelta

from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.verification.errors import Stale

from . import registry
from .access import history_for, owner
from .contracts import KEYS, prepare
from .execution import inspect, process
from .models import PipelineRun
from .observe import budget
from .sources import check, digest
from .views import serialize


def pk(value):
    check(type(value) is int and 0 < value < 2**63, "Select an existing record.")
    return value


def definition(p):
    return {"id": p.id, "name": p.name, "steps": p.steps, "created": p.created}


def save(ws, body):
    name = body.get("name")
    steps = body.get("steps")
    check(isinstance(name, str) and 0 < len(name.strip()) <= 96, "Name your pipeline.")
    check(isinstance(steps, list) and 2 <= len(steps) <= 5, "Use 2 to 5 steps.")
    assembled = []
    for pos, step in enumerate(steps):
        check(isinstance(step, dict), "Select one saved agent per step.")
        rev = registry.get_revision(ws, step.get("revision"))
        project = rev.agent.project
        check(
            project == "assistant" or pos == 0 and project in ("support", "invoice"),
            "Start with a text agent and use a custom assistant for each subsequent step.",
        )
        field = step.get("gate", "")
        expected = step.get("equals", "")
        check(
            isinstance(field, str) and isinstance(expected, str) and len(expected) <= 100,
            "Use a short field value.",
        )
        if field:
            check(
                field in [*KEYS[project], *rev.config["fields"]] and expected.strip(),
                "Choose an output field and an expected value.",
            )
        assembled.append(
            {
                "revision": rev.id,
                "agent": rev.agent.name,
                "version": rev.version,
                "project": project,
                "judge": rev.config["judge"],
                "gate": field,
                "equals": expected.strip() if field else "",
                "review": step.get("review") is True,
            }
        )
    return definition(ws.agent_pipelines.create(name=name.strip(), steps=assembled))


def setup(ws, actor, pipeline, text):
    contexts = []
    versions = []
    signatures = []
    for step in pipeline.steps:
        task = inspect(ws, actor, {**step, "text": text})
        contexts.append(prepare(task.project, task.data))
        versions.append(registry.serialize(task.revision))
        signatures.append(task.signature)
    sig = digest([pipeline.pk, signatures, contexts])
    calls = sum(1 + int(s["judge"]) for s in pipeline.steps)
    return signatures, {
        "signature": sig,
        "contexts": contexts,
        "versions": versions,
        "calls": calls,
        "budget": budget(),
    }


def summary(r):
    return {
        "id": r.pk,
        "pipeline": r.pipeline_id,
        "name": r.pipeline.name,
        "created": r.created,
        "state": r.state,
        "done": len(r.runs),
        "total": len(r.pipeline.steps),
        "version": r.version,
    }


def detail(ws, actor, r):
    runs = history_for(ws, actor).in_bulk(r.runs)
    return {
        **summary(r),
        "runs": [serialize(runs[key]) for key in r.runs if key in runs],
        "text": r.text,
        "steps": r.pipeline.steps,
        "events": r.events,
    }


def advance(ws, actor, r, guard):
    index = len(r.runs)
    step = r.pipeline.steps[index]
    task = inspect(ws, actor, {**step, "text": r.text})
    if task.signature != r.signatures[index]:
        raise Stale("The inspected context has changed. Start a new pipeline run.")
    if index:
        previous = get_object_or_404(history_for(ws, actor), pk=r.runs[-1])
        check(previous.report["passed"], "The prior answer did not pass.")
        task.data["prior_output"] = previous.report["output"]
        task.signature = digest([task.signature, task.data["prior_output"]])
    task.label = f"Pipeline #{r.id} · Step {index + 1}"
    result = process(ws, actor, task, {}, guard=guard)
    r.runs = [*r.runs, result.id]
    if not result.report["passed"]:
        return "blocked"
    if step["gate"] and str(result.report["output"].get(step["gate"])) != step["equals"]:
        return "condition"
    if step["review"]:
        return "review"
    return "complete" if len(r.runs) == len(r.pipeline.steps) else "ready"


def transition(ws, actor, r, body, guard):
    action = body.get("op")
    allowed = {"ready": ("advance", "cancel"), "review": ("approve", "reject", "cancel")}
    if action not in allowed.get(r.state, ()) or r.version != body.get("version"):
        raise Stale("This step is closed or changed. Reopen it from history.")
    now = timezone.now()
    same = PipelineRun.objects.filter(pk=r.pk, version=r.version)
    if not same.filter(Q(lease__isnull=True) | Q(lease__lt=now - timedelta(minutes=2))).update(
        lease=now
    ):
        raise Stale("This step is already running or has changed.")
    try:
        if action == "advance":
            r.state = advance(ws, actor, r, guard)
        elif action == "approve":
            r.state = "ready" if len(r.runs) < len(r.pipeline.steps) else "complete"
        else:
            r.state = "rejected" if action == "reject" else "cancelled"
        r.version += 1
        r.events = [
            *r.events,
            {
                "action": action,
                "step": len(r.runs),
                "state": r.state,
                "at": timezone.now().isoformat(),
            },
        ]
        r.save(update_fields=["state", "version", "events", "runs"])
    finally:
        PipelineRun.objects.filter(pk=r.pk, lease=now).update(lease=None)
    return detail(ws, actor, r)


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def pipelines(request):
    ws, actor = owner(request)
    history = PipelineRun.objects.filter(pipeline__workspace=ws, actor=actor).select_related(
        "pipeline"
    )
    if request.method == "GET":
        rid = request.query_params.get("id")
        if rid is not None:
            check(rid.isascii() and rid.isdigit() and len(rid) < 20, "Select a run.")
            return Response(detail(ws, actor, get_object_or_404(history, pk=pk(int(rid)))))
        return Response(
            {
                "pipelines": [definition(p) for p in ws.agent_pipelines.order_by("-id")[:100]],
                "history": [summary(r) for r in history.order_by("-id")[:100]],
                "budget": budget(),
            }
        )
    body = request.data
    check(isinstance(body, dict), "Choose a pipeline action.")
    op = body.get("op")
    if op == "save":
        return Response(save(ws, body))
    if op in ("inspect", "start"):
        template = get_object_or_404(ws.agent_pipelines, pk=pk(body.get("pipeline")))
        sigs, preview = setup(ws, actor, template, body.get("text"))
        if op == "inspect":
            return Response(preview)
        check(
            body.get("signature") == preview["signature"],
            "Inspect the full pipeline before running.",
        )
        started = template.attempts.create(actor=actor, text=body["text"], signatures=sigs)
        return Response(detail(ws, actor, started))
    run = get_object_or_404(history, pk=pk(body.get("id")))
    return Response(transition(ws, actor, run, body, lambda: owner(request) == (ws, actor)))
