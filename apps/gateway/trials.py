"""One-click path from a client outcome to an inspected, reproducible prompt comparison."""

from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.projects import datasets, dimensions, execution, experiments, registry
from apps.projects.access import owner
from apps.projects.models import Experiment
from apps.projects.observe import budget
from apps.projects.sources import check, digest
from apps.verification.errors import Stale

from . import returns


def capture_batch(ws, actor, value):
    """Prepare trace-linked labels in caller order. Persist only in the dataset editor."""
    parts = value.split(",")
    check(
        1 <= len(parts) <= 20
        and all(i.isascii() and i.isdigit() and len(i) <= 19 and 0 < int(i) < 2**63 for i in parts),
        "Choose up to twenty application returns.",
    )
    keys = list(map(int, parts))
    check(len(set(keys)) == len(keys), "Choose each return only once.")
    available = returns.visible(ws, actor).in_bulk(keys)
    if len(available) != len(keys):
        raise Http404
    rows = [available[key] for key in keys]
    profiles = {
        (row.request.grant.application_id, row.request.grant.target, row.request.run.project)
        for row in rows
    }
    check(len(profiles) == 1, "Choose returns from one application and destination.")
    cases = []
    for row in rows:
        run = row.request.run
        data = dimensions.capture(ws, actor, run)
        case = data["cases"][0]
        check("policy" in case, "The original application policy is unavailable.")
        cases.append(
            {
                **case,
                "name": f"{row.source_id} · v{row.source_version} · trace #{run.id}",
                "group": row.source_id,
            }
        )
    first = rows[0].request
    return {
        "project": first.run.project,
        "name": first.grant.application.name + " · regression",
        "cases": cases,
    }


def history(ws, actor, run):
    earlier = Experiment.objects.filter(
        dataset__workspace=ws, actor=actor, dataset__cases__0__source_run=run.pk
    )
    return [
        experiments.summary(exp)
        for exp in earlier.select_related("dataset", "candidate").order_by("-id")[:10]
    ]


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def trials(request):
    ws, actor = owner(request)
    body = request.query_params if request.method == "GET" else request.data
    check(isinstance(body, dict), "Choose an application draft.")
    if request.method == "GET" and "batch" in body:
        return Response(capture_batch(ws, actor, body["batch"]))
    key = body.get("id")
    if isinstance(key, str) and key.isascii() and key.isdigit() and len(key) < 19:
        key = int(key)
    row = get_object_or_404(returns.visible(ws, actor), pk=experiments.key(key))
    run = row.request.run
    base = row.request.grant.revision
    agent = base.agent
    capture = dimensions.capture(ws, actor, run)
    label = capture["cases"][0]
    if request.method == "GET":
        return Response(
            {
                "original": returns.detail(row),
                "revision": registry.serialize(base),
                "case": label,
                "history": history(ws, actor, run),
                "budget": budget(),
            }
        )
    op = body.get("op")
    prompt = body.get("prompt")
    check(
        op in ("preview", "start")
        and isinstance(prompt, str)
        and prompt.strip() != base.prompt.strip()
        and "{{" not in prompt
        and "}}" not in prompt,
        "Write a different, fully rendered instruction.",
    )
    config = {k: v for k, v in base.config.items() if k not in ("note", "template")}
    definition = {
        **config,
        "name": agent.name,
        "project": agent.project,
        "agent": agent.pk,
        "head": agent.head,
        "prompt": prompt.strip(),
        "note": f"Test against client trace #{run.id}",
    }
    registry.definition(ws, definition)
    task = execution.inspect(
        ws,
        actor,
        {"revision": base.id, "project": agent.project, "key": label["key"], "text": label["text"]},
    )
    if task.data != (run.retained_input or {}).get("context"):
        raise Stale(
            "The original tools returned different evidence. Capture the trace as a new dataset and compare both versions."
        )
    signature = digest([row.pk, definition, run.pk, task.data, label])
    if op == "preview":
        return Response(
            {
                "signature": signature,
                "case": label,
                "context": task.data,
                "calls": 1 + int(config["judge"]),
                "model": config["model"],
                "budget": budget(),
            }
        )
    if signature != body.get("signature"):
        raise Stale("The prompt or agent changed. Inspect this comparison again.")
    with transaction.atomic():
        revision = registry.save(ws, definition)
        dataset = datasets.create(
            ws,
            {**capture, "name": f"{row.source_id[:48]} · trace #{run.id} · v{revision['version']}"},
        )
        # The source, tools and model are identical. Reuse the recorded baseline.
        # The normal advance endpoint executes only the unrun candidate.
        exp = Experiment.objects.create(
            dataset=dataset,
            actor=actor,
            baseline=base,
            candidate_id=revision["id"],
            signatures=[run.signature, run.signature],
            cells=[{**datasets.assess(run, dataset.cases[0]), "reused": True}],
        )
    return Response(experiments.detail(ws, actor, exp))
