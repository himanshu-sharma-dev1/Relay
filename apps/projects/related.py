"""Connect the visible trace window to existing records without interpreting model output."""

import re
from collections import defaultdict

from rest_framework.exceptions import ValidationError

from apps.gateway.activity import visible_invocations
from apps.workflows.models import Attempt

from . import receipts, sources
from .models import Exchange, Experiment, PipelineRun


def for_runs(ws, actor, runs):
    links = {r.pk: {} for r in runs}
    if not links:
        return links

    exchanges = Exchange.objects.filter(
        run_id__in=links,
        conversation__actor=actor,
        conversation__revision__agent__workspace=ws,
    )
    for run, thread in exchanges.values_list("run_id", "conversation_id"):
        links[run]["thread"] = thread

    jobs = (
        visible_invocations(ws, actor)
        .filter(run_id__in=links)
        .prefetch_related(None)
        .select_related(None)
        .select_related("delivery", "grant__application")
        .only(
            "run_id",
            "delivery__id",
            "delivery__state",
            "delivery__expires",
            "grant__application__name",
            "grant__application__environment",
        )
    )
    for job in jobs:
        link = links[job.run_id]
        link["invocation"] = job.pk
        delivery = getattr(job, "delivery", None)
        if delivery:
            link["delivery"] = delivery.pk
            app = job.grant.application
            if app:
                link["destination"] = {
                    "channel": f"app-{app.id}",
                    "name": app.name,
                    "environment": app.environment,
                    "state": delivery.effective_state,
                }

    # Use the same windows as the pipeline and experiment libraries. One run
    # can belong to a later rescore too, so prefer the newest scorecard.
    sessions = PipelineRun.objects.filter(pipeline__workspace=ws, actor=actor)
    for path, steps in sessions.order_by("-id").values_list("id", "runs")[:100]:
        for run in steps:
            if run in links:
                links[run]["pipeline"] = path
    trials = Experiment.objects.filter(dataset__workspace=ws, actor=actor)
    for trial, dataset, cells in trials.order_by("-id").values_list("id", "dataset_id", "cells")[
        :50
    ]:
        for cell in cells:
            run = cell["run"]
            if run in links and "experiment" not in links[run]:
                links[run].update(experiment=trial, dataset=dataset)

    workflows = Attempt.objects.filter(
        run__edition__workflow__workspace=ws, run__actor=actor, trace_id__in=links
    )
    for trace, run in workflows.values_list("trace_id", "run_id"):
        links[trace]["workflow"] = run

    fielddesk_outcomes(ws, runs, links)
    return {key: value for key, value in links.items() if value}


def fielddesk_outcomes(ws, runs, links):
    """Group local attempts by source. One receipt can credit only its own exact run."""
    cases = defaultdict(list)
    for run in runs:
        if (
            run.project in ("invoice", "support")
            and "invocation" not in links[run.pk]
            and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", run.source)
        ):
            cases[run.source].append(run)
    original = sources.pinned_requests(ws, list(cases))
    for key, attempts in cases.items():
        try:
            data = sources.read(key)
        except (OSError, ValidationError):
            data = None
        if data:
            signature = sources.digest([data["project"], data["text"]])
            state, result, _ = receipts.verified_read(key, data, attempts)
        for run in attempts:
            link = links[run.pk]
            if data and data["project"] == run.project:
                link["request"] = key
            if not data:
                status = "unknown"
            elif (
                data["project"] != run.project
                or original.get(key, signature) != signature
                or run.report.get("source_digest", run.signature) != signature
            ):
                status = "stale"
            elif result:
                status = "verified" if result["run"] == run.pk else "different run"
            elif state == "conflict":
                status = "conflict"
            else:
                status = "review" if run.report["passed"] else "held"
            link["destination"] = {
                "channel": "fielddesk",
                "name": "Fielddesk",
                "environment": "local",
                "state": status,
            }
