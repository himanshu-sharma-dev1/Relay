from django.conf import settings
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.projects.access import owner
from apps.projects.models import AgentRevision
from apps.projects.pipelines import pk
from apps.projects.sources import check, fielddesk_items
from apps.verification.errors import Stale

from . import dispatch, engine, planning, schema, triggers
from .models import Edition, Execution, Trigger


def definition(item):
    return {
        "id": item.pk,
        "name": item.name,
        "workflow": item.workflow_id,
        "version": item.version,
        "nodes": item.nodes,
        "created": item.created,
    }


def summary(run):
    return {
        "id": run.id,
        "edition": run.edition_id,
        "name": run.edition.name,
        "revision": run.edition.version,
        "version": run.version,
        "state": run.state,
        "cursor": run.cursor,
        "key": run.key,
        "correlation": run.correlation,
        "created": run.created,
        "updated": run.updated,
        "wake": run.wake,
        "expires": run.expires,
        "trigger": run.trigger_id,
        "incident": run.enquiry_id,
    }


def detail(run):
    return {
        **summary(run),
        "source": run.source,
        "proposal": run.proposal,
        "definition": definition(run.edition),
        "steps": [
            {
                "id": step.pk,
                "node": step.node,
                "kind": step.kind,
                "action": step.action,
                "status": step.status,
                "output": step.output,
                "trace": step.trace_id,
                "pipeline": step.pipeline_id,
                "created": step.created,
                "ms": round(1000 * (step.finished - step.created).total_seconds(), 2)
                if step.finished
                else None,
            }
            for step in run.attempts.order_by("id")
        ],
    }


def number(raw):
    check(
        isinstance(raw, str) and raw.isascii() and raw.isdigit() and len(raw) <= 19,
        "Select a workflow run.",
    )
    return pk(int(raw))


def history(ws, actor):
    return (
        Execution.objects.select_related("edition")
        .filter(edition__workflow__workspace=ws, actor=actor)
        .order_by("-updated")
    )


def library(ws, actor, runs, editions, sources):
    versions = (
        AgentRevision.objects.select_related("agent")
        .filter(agent__workspace=ws)
        .exclude(agent__project="devops")
        .order_by("-id")
    )
    return {
        "lab": settings.RELAY_WORKFLOW_LAB,
        "definitions": [definition(item) for item in editions.order_by("-id")[:80]],
        "history": [summary(r) for r in runs[:100]],
        "reviews": runs.filter(state="review").count(),
        "agents": [
            {"id": v.pk, "name": v.agent.name, "version": v.version} for v in versions[:120]
        ],
        "pipelines": list(ws.agent_pipelines.order_by("-id").values("id", "name")[:60]),
        "fielddesk": fielddesk_items(),
        "incidents": list(
            ws.enquiry_set.filter(incident__isnull=False)
            .order_by("-pk")
            .values("id", "external_id")[:80]
        ),
        "outputs": schema.OUTPUTS,
        "triggers": list(
            sources.filter(active=True)
            .order_by("-id")
            .values("id", "edition", "kind", "due", "created", "edition__name", "edition__version")
        ),
    }


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def workflows(request):
    ws, actor = owner(request)
    runs = history(ws, actor)
    editions = Edition.objects.filter(workflow__workspace=ws)
    sources = Trigger.objects.filter(edition__workflow__workspace=ws, actor=actor)
    if request.method == "GET":
        if "run" in request.query_params:
            return Response(detail(get_object_or_404(runs, pk=number(request.query_params["run"]))))
        if request.query_params.get("queue") == "1":
            return Response({"items": [summary(r) for r in runs.filter(state="review")[:100]]})
        return Response(library(ws, actor, runs, editions, sources))
    body = request.data
    check(isinstance(body, dict), "Choose a workflow operation.")
    op = body.get("op")
    if op == "save":
        return Response(definition(schema.save(ws, body)))
    if op == "probe":
        return Response(dispatch.check_lab())
    if op == "tick":
        return Response({"queued": triggers.due(ws, actor)})
    if op == "disable":
        row = get_object_or_404(sources, pk=pk(body.get("trigger")))
        row.active = False
        row.save(update_fields=["active"])
        return Response({"disabled": True})

    def guard():
        return owner(request) == (ws, actor)

    if op in ("preview", "start", "enable"):
        edition = get_object_or_404(editions, pk=pk(body.get("edition")))
        if op == "enable":
            return triggers.enable(ws, edition, actor, body)
        plan = planning.plan(ws, edition, body.get("input"))
        if op == "preview":
            return Response(plan)
        if body.get("signature") != plan["signature"]:
            raise Stale("Inspect this source and version before running.")
        check(plan["enabled"], "Open the isolated workflow lab to dispatch a synthetic handoff.")
        run, created = planning.new_run(edition, actor, body.get("key"), plan["source"])
        if created:
            engine.transition(ws, run, {"op": "advance", "version": run.version}, guard)
        return Response(detail(run))
    run = get_object_or_404(runs, pk=pk(body.get("run")))
    result = engine.transition(ws, run, body, guard)
    return Response(result if op == "inspect" else detail(run))
