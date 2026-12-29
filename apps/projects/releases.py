"""Check server-owned experiment evidence before changing a local publication."""

from django.conf import settings
from django.db import models, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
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
        "rolled_back": item.rolled_back,
        "rollback_actor": item.rollback_actor,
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


def rollback(ws, actor, records, data):
    item = get_object_or_404(
        ExperimentRelease.objects.select_for_update(),
        experiment__in=records,
        pk=experiments.key(data.get("release")),
    )
    revision = item.experiment.versions[-1]
    agent = get_object_or_404(ws.custom_agents.select_for_update(), pk=revision.agent_id)
    if (
        item.rolled_back
        or agent.published_id != revision.id
        or ExperimentRelease.objects.filter(pk__gt=item.pk, experiment__in=records)
        .filter(
            models.Q(experiment__candidate__agent=agent)
            | models.Q(experiment__candidate=None, experiment__baseline__agent=agent)
        )
        .exists()
    ):
        raise Stale("The publication has changed. Reopen the latest release.")
    target = agent.versions.filter(version=item.previous).first() if item.previous else None
    check(not item.previous or target, "The previous version is unavailable.")
    if target and "knowledge" in target.config["tools"]:
        knowledge.documents(ws, target.config["documents"])

    def keys(rev):
        return (
            list(
                ws.grants.filter(revision=rev, revoked=None)
                .order_by("id")
                .values_list("id", flat=True)
            )
            if rev
            else []
        )

    outgoing, incoming = keys(revision), keys(target)
    signature = digest([item.pk, agent.published_id, item.previous, outgoing, incoming])
    if data["op"] == "preview_rollback":
        return Response(
            {
                "release": item.pk,
                "signature": signature,
                "current": revision.version,
                "previous": item.previous,
                "deactivating": len(outgoing),
                "activating": len(incoming),
            }
        )
    if signature != data.get("signature"):
        raise Stale("Review the current release and client impact again.")
    agent.published = target
    agent.save(update_fields=["published", "updated"])
    item.rolled_back = timezone.now()
    item.rollback_actor = actor
    item.save(update_fields=["rolled_back", "rollback_actor"])
    return Response(receipt(item))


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
    if isinstance(data, dict) and data.get("op") in ("preview_rollback", "rollback"):
        return rollback(ws, actor, records, data)
    check(
        isinstance(data, dict) and data.get("op") in ("check", "publish"),
        "Inspect a completed experiment.",
    )
    exp = get_object_or_404(records, pk=experiments.key(data.get("experiment")))
    limits = data.get("limits", {})
    report = experiments.detail(ws, actor, exp)
    verdict = evaluate(report, limits)
    revision = exp.versions[-1]
    proposal = getattr(revision, "proposal", None)
    if proposal and (
        proposal.holdout_id != exp.id or proposal.declined or not grade(report)["passed"]
    ):
        verdict["reasons"].append("final_review_required")
        verdict["passed"] = False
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
