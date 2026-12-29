"""Connect the visible trace window to existing records without interpreting model output."""

from apps.gateway.activity import visible_invocations
from apps.workflows.models import Attempt

from . import sources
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

    jobs = visible_invocations(ws, actor).filter(run_id__in=links)
    for run, request, delivery in jobs.values_list("run_id", "pk", "delivery__id"):
        links[run]["invocation"] = request
        if delivery:
            links[run]["delivery"] = delivery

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

    cases = [r for r in runs if r.project in ("invoice", "support")]
    if cases:
        requests = {(item["id"], item["project"]) for item in sources.fielddesk_items()}
        for run in cases:
            if (run.source, run.project) in requests:
                links[run.pk]["request"] = run.source
    return {key: value for key, value in links.items() if value}
