"""Compact snapshot of the signed-in operator's AI tasks and open work."""

from collections import Counter

from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.builds.models import Build
from apps.builds.services import visible
from apps.gateway.models import ExternalTrace
from apps.investigations.providers import configured

from . import experiments, fielddesk, handoffs, pipelines
from .access import history_for, owner
from .models import Conversation, Experiment, PipelineRun
from .observe import budget


def compact(run):
    return {
        "id": run.pk,
        "project": run.project,
        "source": run.source,
        "model": run.model,
        "created": run.created,
        "agent": run.report.get("agent"),
        "trace": run.report["trace"],
        "passed": run.report["passed"],
        "ms": run.report["ms"],
        "checks": run.report.get("checks", {}),
        "score": (run.report.get("judge") or {}).get("score"),
    }


@api_view(["GET"])
@permission_classes([AllowAny])
def home(request):
    ws, actor = owner(request)
    runs = history_for(ws, actor)
    profile = configured()
    builds = Build.objects.filter(watch__in=visible(ws))
    experiments_qs = Experiment.objects.filter(actor=actor, dataset__workspace=ws).select_related(
        "dataset"
    )
    sessions = PipelineRun.objects.filter(actor=actor, pipeline__workspace=ws).select_related(
        "pipeline"
    )
    items = fielddesk.listing(ws, runs)
    actions = [
        {"id": i["id"], "state": i["state"], "project": i["project"]}
        for i in items
        if i["state"] != "verified"
    ]
    thread = (
        Conversation.objects.filter(revision__agent__workspace=ws, actor=actor, archived=False)
        .order_by("-updated")
        .first()
    )
    citation = None
    if thread:
        latest = runs.filter(exchange__conversation=thread).only("report").first()
        if latest:
            ref = latest.report.get("output", {}).get("citation")
            if ref and any(item["ref"] == ref for item in latest.report.get("references", [])):
                citation = ref
    selected = next((i for i in items if i["state"] in ("blocked", "conflict")), None) or next(
        iter(items), None
    )
    example = None
    if selected:
        request_key = selected["id"]
        example = {
            "id": request_key,
            "enquiry": handoffs.enquiry_id(ws, request_key),
            "run": runs.filter(source=request_key, project=selected["project"])
            .values_list("pk", flat=True)
            .first(),
        }
    totals = {
        "runs": runs.count(),
        "agents": ws.custom_agents.count(),
        "published": ws.custom_agents.filter(published__isnull=False).count(),
        "documents": ws.reference_docs.filter(archived=False).count(),
        "pipelines": ws.agent_pipelines.count(),
        "datasets": ws.evaluation_sets.count(),
        "experiments": experiments_qs.count(),
        "traces": ExternalTrace.objects.filter(grant__workspace=ws).count(),
        "builds": builds.count(),
        "inspected": builds.filter(inspected__isnull=False).count(),
        "queued": len(items),
        "receipts": len(items) - len(actions),
        "reviews": sessions.filter(state="review").count(),
        "unreviewed": runs.filter(review__isnull=True).count(),
    }
    return Response(
        {
            "checked": timezone.now(),
            "walkthrough": {
                "thread": thread.pk if thread else None,
                "revision": thread.revision_id if thread else None,
                "citation": citation,
                "request": example,
            },
            "totals": totals,
            "runs": [compact(r) for r in runs[:100]],
            "recent": [experiments.summary(r) for r in experiments_qs.order_by("-id")[:3]],
            "paths": [pipelines.summary(r) for r in sessions.order_by("-id")[:3]],
            "decisions": [
                pipelines.summary(r) for r in sessions.filter(state="review").order_by("-id")[:6]
            ],
            "requests": actions[:6],
            "tasks": dict(Counter(i["project"] for i in items)),
            "budget": budget(),
            "provider": profile.model,
            "configured": bool(profile.key),
        }
    )
