"""Check server-owned experiment evidence before changing a local publication."""

from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.verification.errors import Stale

from . import experiments, knowledge
from .access import owner
from .models import Experiment, ExperimentRelease
from .quality import grade
from .sources import check, digest


def receipt(item):
    revision = item.experiment.versions[-1]
    return {
        "id": item.pk,
        "name": revision.agent.name,
        "target": revision.version,
        "experiment": item.experiment_id,
        "previous": item.previous,
        "created": item.created,
        "limits": item.limits,
        "verdict": item.verdict,
    }


def evaluate(report, limits):
    check(
        isinstance(limits, dict) and not limits.keys() - {"min_match", "max_p95_ms", "max_usd"},
        "Specify match, latency or cost limits.",
    )
    try:
        return grade(
            report, limits.get("min_match", 1), limits.get("max_p95_ms"), limits.get("max_usd")
        )
    except ValueError as exc:
        raise ValidationError(str(exc)) from exc


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
@transaction.atomic
def releases(request):
    ws, actor = owner(request)
    records = Experiment.objects.filter(actor=actor, dataset__workspace=ws)
    if request.method == "GET":
        history = (
            ExperimentRelease.objects.filter(experiment__in=records)
            .select_related("experiment__baseline__agent", "experiment__candidate__agent")
            .order_by("-id")[:50]
        )
        return Response({"history": [receipt(r) for r in history]})
    data = request.data
    check(
        isinstance(data, dict) and data.get("op") in ("check", "publish"),
        "Inspect a completed experiment.",
    )
    exp = get_object_or_404(records, pk=experiments.key(data.get("experiment")))
    limits = data.get("limits", {})
    report = experiments.detail(ws, actor, exp)
    verdict = evaluate(report, limits)
    revision = exp.versions[-1]
    agent = get_object_or_404(ws.custom_agents.select_for_update(), pk=revision.agent_id)
    current = agent.published.version if agent.published_id else None
    same = agent.published_id == revision.id

    def grants(rev):
        return (
            ws.grants.filter(revision_id=rev, revoked__isnull=True).count()
            if rev and not same
            else 0
        )

    model = revision.config.get("model") or settings.RELAY_GEMINI_MODEL
    tested_models = sorted(
        {
            cell["run"]["model"]
            for cell in report["cells"][len(exp.versions) - 1 :: len(exp.versions)]
        }
    )
    decision = {
        "model": model,
        "tested_models": tested_models,
        "name": agent.name,
        "current": current,
        "target": revision.version,
        "experiment": exp.pk,
        "deactivating": grants(agent.published_id),
        "activating": grants(revision.pk),
        "limits": limits,
        "verdict": verdict,
    }
    signature = digest([decision, revision.id, agent.published_id])
    if data["op"] == "check":
        return Response({**decision, "signature": signature})
    if signature != data.get("signature"):
        raise Stale("The release or limits changed. Check this version again.")
    check(verdict["passed"] and not same, "Choose a passing version that is not already published.")
    check(
        tested_models == [model],
        "This version would use a different model. Test its current configuration first.",
    )
    if "knowledge" in revision.config["tools"]:
        knowledge.documents(ws, revision.config["documents"])
    agent.published = revision
    agent.save(update_fields=["published", "updated"])
    item = exp.releases.create(previous=current, limits=limits, verdict=verdict)
    return Response(receipt(item))
