"""Freeze candidate versions and bind validation and final runs to their reviewed cases."""

from django.db import transaction
from django.shortcuts import get_object_or_404

from apps.verification.errors import Stale

from . import experiments, registry
from .models import Candidate, Optimization
from .quality import grade
from .sources import check


def results(ws, actor, trial):
    if not trial:
        return None
    if not trial.complete:
        return {"id": trial.pk, "complete": False, "done": len(trial.cells)}
    report = experiments.detail(ws, actor, trial)
    try:
        verdict = grade(report)
    except ValueError:
        return {"id": trial.pk, "complete": True, "passed": False, "reasons": ["missing_evidence"]}
    cost = verdict["estimate_usd"]
    return {
        **verdict,
        "id": trial.pk,
        "complete": True,
        "improvements": report["improvements"],
        "regressions": report["regressions"],
        "cost_per_match": cost / verdict["matches"]
        if cost is not None and verdict["matches"]
        else None,
    }


def state(ws, actor, row):
    return {
        "id": row.pk,
        "position": row.position,
        "revision": row.revision_id,
        "version": row.revision.version,
        "declined": row.declined,
        "validation": results(ws, actor, row.validation),
        "holdout": results(ws, actor, row.holdout),
    }


def batch_info(ws, actor, batch):
    candidates = [
        state(ws, actor, c)
        for c in batch.candidates.select_related("revision", "validation", "holdout").order_by(
            "position"
        )
    ]
    eligible = [
        c for c in candidates if not c["declined"] and (c["validation"] or {}).get("passed")
    ]

    def rank(c):
        trial = c["validation"]
        price = trial["cost_per_match"]
        return (-trial["improvements"], price is None, price or 0, trial["p95_ms"])

    return {
        "id": batch.pk,
        "model": batch.model,
        "usage": batch.usage,
        "created": batch.created,
        "validation": batch.validation.name,
        "holdout": batch.holdout.name,
        "proposals": batch.proposals,
        "candidates": candidates,
        "ranking": [x["id"] for x in sorted(eligible, key=rank)],
    }


@transaction.atomic
def materialize(ws, actor, data):
    batch = get_object_or_404(
        Optimization.objects.select_for_update(),
        actor=actor,
        source__dataset__workspace=ws,
        pk=experiments.key(data.get("batch")),
    )
    index = data.get("position")
    check(type(index) is int and 0 <= index < len(batch.proposals), "Select a proposed revision.")
    existing = batch.candidates.filter(position=index).first()
    if existing:
        return state(ws, actor, existing)
    check(
        not batch.candidates.filter(holdout__isnull=False).exists(),
        "This batch has entered final review.",
    )
    base = batch.source.versions[-1]
    item = batch.proposals[index]
    agent = ws.custom_agents.select_for_update().get(pk=base.agent_id)
    definition = registry.serialize(base)
    definition.pop("template", None)
    definition.update(
        head=agent.head,
        prompt=item["prompt"],
        note=("Proposal from experiment #" + str(batch.source_id) + " · " + item["effect"])[:160],
    )
    version = registry.save(ws, definition)
    candidate = batch.candidates.create(position=index, revision_id=version["id"])
    return state(ws, actor, candidate)


@transaction.atomic
def action(ws, actor, data):
    row = get_object_or_404(
        Candidate.objects.select_for_update(),
        batch__actor=actor,
        batch__source__dataset__workspace=ws,
        pk=experiments.key(data.get("candidate")),
    )
    batch = Optimization.objects.select_for_update().get(pk=row.batch_id)
    if data["op"] == "decline":
        reason = data.get("reason")
        check(
            isinstance(reason, str) and 0 < len(reason.strip()) <= 280,
            "Give a reason for declining this candidate.",
        )
        check(
            row.revision.agent.published_id != row.revision_id,
            "Roll back the current publication first.",
        )
        check(not row.declined, "This proposal has already been declined.")
        row.declined = reason.strip()
        row.save(update_fields=["declined"])
        return state(ws, actor, row)
    check(not row.declined, "This candidate was declined.")
    stage = data.get("stage")
    check(stage in ("validation", "holdout"), "Choose validation or final review.")
    if getattr(row, stage + "_id") or batch.candidates.filter(holdout__isnull=False).exists():
        raise Stale("This comparison has already started. Reopen its saved result.")
    if stage == "holdout":
        check(
            (results(ws, actor, row.validation) or {}).get("passed"),
            "Pass validation before opening the untouched cases.",
        )
        check(
            not batch.holdout.experiments.exists(),
            "The final examples have already been used. Create a fresh split.",
        )
    trial, preview = experiments.matrix(
        ws,
        actor,
        {
            "baseline": batch.source.versions[-1].pk,
            "candidate": row.revision_id,
            "dataset": getattr(batch, stage + "_id"),
        },
    )
    if data["op"] == "inspect_trial":
        return preview
    check(preview["signature"] == data.get("signature"), "Inspect the exact comparison first.")
    trial.save()
    setattr(row, stage, trial)
    row.save(update_fields=[stage])
    return experiments.detail(ws, actor, trial)
