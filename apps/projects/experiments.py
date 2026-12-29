"""Advance one inspected test case per request. Closing the page pauses the batch."""

from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.verification.errors import Stale

from . import datasets, registry
from .access import history_for, owner
from .contracts import prepare
from .execution import inspect, process
from .models import Experiment
from .observe import budget
from .sources import check, digest
from .views import serialize as run_detail


def key(value):
    check(type(value) is int and 0 < value < 2**63, "Select an existing record.")
    return value


def assemble(ws, actor, dataset, row, revision):
    task = inspect(
        ws,
        actor,
        {
            "project": dataset.project,
            "revision": revision.id,
            "text": row["text"],
            "key": row["key"],
        },
    )

    if row.get("policy") and row.get("source_run"):
        previous = get_object_or_404(history_for(ws, actor), pk=row["source_run"])
        if (previous.retained_input or {}).get("context") == task.data:
            task.signature = previous.signature
    return task


def matrix(ws, actor, body):
    dataset = get_object_or_404(ws.evaluation_sets, pk=key(body.get("dataset")))
    baseline = registry.get_revision(ws, body.get("baseline"))
    candidate = registry.get_revision(ws, body["candidate"]) if body.get("candidate") else None
    check(baseline != candidate, "Choose two different versions or run just the baseline.")
    exp = Experiment(dataset=dataset, actor=actor, baseline=baseline, candidate=candidate)
    contexts = []
    calls = 0
    exp.signatures = []
    for row in dataset.cases:
        for revision in exp.versions:
            task = assemble(ws, actor, dataset, row, revision)
            contexts.append(prepare(dataset.project, task.data))
            calls += 1 + int(revision.config["judge"])
            exp.signatures.append(task.signature)
    signature = digest([dataset.pk, [v.id for v in exp.versions], contexts])
    return exp, {
        "signature": signature,
        "calls": calls,
        "contexts": contexts,
        "budget": budget(),
        "versions": [registry.serialize(r) for r in exp.versions],
    }


def summary(exp):
    pairs = list(zip(exp.cells[::2], exp.cells[1::2], strict=False)) if exp.candidate_id else []
    return {
        "id": exp.pk,
        "name": exp.dataset.name,
        "dataset": exp.dataset_id,
        "rescored_from": exp.rescored_from_id,
        "created": exp.created,
        "steps": len(exp.signatures),
        "done": len(exp.cells),
        "complete": exp.complete,
        "matched": sum(c["matched"] for c in exp.cells),
        "regressions": sum(a["matched"] and not b["matched"] for a, b in pairs),
        "improvements": sum(b["matched"] and not a["matched"] for a, b in pairs),
    }


def detail(ws, actor, exp):
    runs = history_for(ws, actor).in_bulk([cell["run"] for cell in exp.cells])
    proposal = getattr(exp, "validation_for", None) or getattr(exp, "holdout_for", None)
    return {
        **summary(exp),
        "optimization": (
            {
                "source": proposal.batch.source_id,
                "stage": "validation" if proposal.validation_id == exp.id else "holdout",
            }
            if proposal
            else None
        ),
        "cases": exp.dataset.cases,
        "project": exp.dataset.project,
        "versions": [registry.serialize(v) for v in exp.versions],
        "cells": [
            {**c, "run": run_detail(runs[c["run"]]) if c["run"] in runs else None}
            for c in exp.cells
        ],
    }


def advance(ws, actor, exp, step, guard):
    if type(step) is not int or step != len(exp.cells) or exp.complete:
        raise Stale("This test has already advanced. Open the latest result.")
    now = timezone.now()
    # A lease prevents two open tabs from sending the same case.
    row = Experiment.objects.filter(pk=exp.pk, cells=exp.cells)
    claimed = row.filter(Q(lease__isnull=True) | Q(lease__lt=now - timedelta(minutes=2))).update(
        lease=now
    )
    if not claimed:
        raise Stale("A run is active or the result changed. Reopen it from history.")
    try:
        pos, col = divmod(step, len(exp.versions))
        item = exp.dataset.cases[pos]
        task = assemble(ws, actor, exp.dataset, item, exp.versions[col])
        if task.signature != exp.signatures[step]:
            raise Stale("The source changed. Inspect a new experiment.")
        run = process(ws, actor, task, {}, guard=guard)
        if item.get("policy"):
            from apps.gateway.records import policy

            policy(item["policy"], item, run)
        exp.cells = [*exp.cells, datasets.assess(run, item)]
        exp.save(update_fields=["cells"])
        return detail(ws, actor, exp)
    finally:
        Experiment.objects.filter(pk=exp.pk, lease=now).update(lease=None)


def rescore(ws, actor, original, dataset):
    """Grade captured outputs again without executing the agents or changing old evidence."""
    check(original.complete, "Finish the comparison before rescoring it.")
    check(original.dataset_id != dataset.pk, "Choose a new copy of the dataset.")

    def inputs(d):
        return [(row["key"], row["text"], row.get("policy")) for row in d.cases]

    check(
        original.dataset.project == dataset.project and inputs(original.dataset) == inputs(dataset),
        "Use the same project and inputs in exactly the original order.",
    )
    evidence = history_for(ws, actor).in_bulk([cell["run"] for cell in original.cells])
    check(all(c["run"] in evidence for c in original.cells), "A saved run is no longer available.")
    width = len(original.versions)
    return Experiment.objects.create(
        dataset=dataset,
        actor=actor,
        baseline=original.baseline,
        candidate=original.candidate,
        signatures=original.signatures,
        rescored_from=original,
        cells=[
            datasets.assess(evidence[c["run"]], dataset.cases[i // width])
            for i, c in enumerate(original.cells)
        ],
    )


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def experiments(request):
    ws, actor = owner(request)
    history = Experiment.objects.filter(dataset__workspace=ws, actor=actor).select_related(
        "dataset", "baseline__agent", "candidate__agent"
    )
    if request.method == "GET":
        value = request.query_params.get("id")
        if value is None:
            return Response(
                {
                    "history": [summary(exp) for exp in history.order_by("-id")[:50]],
                    "budget": budget(),
                }
            )
        check(value.isascii() and value.isdigit() and len(value) <= 19, "Choose an experiment.")
        return Response(detail(ws, actor, get_object_or_404(history, pk=key(int(value)))))
    body = request.data
    check(isinstance(body, dict), "Choose an experiment.")
    if body.get("op") == "rescore":
        original = get_object_or_404(history, pk=key(body.get("id")))
        with transaction.atomic():
            dataset = (
                datasets.create(ws, body["copy"])
                if isinstance(body.get("copy"), dict)
                else get_object_or_404(ws.evaluation_sets, pk=key(body.get("dataset")))
            )
            return Response(detail(ws, actor, rescore(ws, actor, original, dataset)))
    if body.get("op") == "advance":
        exp = get_object_or_404(history, pk=key(body.get("id")))
        return Response(
            advance(ws, actor, exp, body.get("step"), lambda: owner(request) == (ws, actor))
        )
    check(body.get("op") in ("preview", "start"), "Choose an experiment action.")
    exp, preview = matrix(ws, actor, body)
    if body["op"] == "preview":
        return Response(preview)
    check(preview["signature"] == body.get("signature"), "Inspect this exact test matrix first.")
    exp.save()
    return Response(detail(ws, actor, exp))
