"""Replay opt-in inputs and run a paired comparison after inspecting both contexts."""

import json

from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .access import history_for, owner
from .contracts import PROMPTS, prepare
from .execution import inspect, process
from .models import Exchange
from .observe import budget
from .registry import get_revision
from .sources import check, digest, items
from .views import serialize


def available_inputs(ws, actor, project):
    inputs = []
    saved = history_for(ws, actor).filter(project=project, retained_input__isnull=False)
    for run in saved[:40]:
        origin = run.retained_input
        inputs.append(
            {
                "label": f"Trace #{run.pk} · {run.source}",
                "run": run.pk,
                "text": origin["text"],
                "key": origin.get("key", "") if project == "devops" else "",
            }
        )
    if project == "assistant":
        questions = Exchange.objects.filter(
            run__in=history_for(ws, actor), conversation__actor=actor
        ).order_by("-id")
        inputs.extend(
            {
                "label": f"Chat #{q.conversation_id} · trace #{q.run_id}",
                "run": q.run_id,
                "text": q.question,
                "key": "",
            }
            for q in questions[:30]
        )
    for dataset in ws.evaluation_sets.filter(project=project).order_by("-id")[:20]:
        for index, case in enumerate(dataset.cases):
            inputs.append(
                {
                    "label": f"{dataset.name} · {case['name']}",
                    "dataset": dataset.pk,
                    "index": index,
                    "text": case["text"],
                    "key": case["key"],
                    "expect": case["expect"],
                }
            )
    return inputs


def comparable(rev):
    return {k: v for k, v in rev.config.items() if k not in ("note", "template")}


def pair(ws, actor, body):
    left, right = (get_revision(ws, body.get(k)) for k in ("left", "right"))
    check(
        left != right and left.agent.project == right.agent.project,
        "Choose different versions of the same task.",
    )
    inputs = {"key": body.get("key"), "text": body.get("text"), "project": left.agent.project}
    a, b = [inspect(ws, actor, {**inputs, "revision": v.pk}) for v in (left, right)]
    same = comparable(left) == comparable(right)
    if same:
        check(
            a.signature == b.signature,
            "The evidence changed while preparing the comparison. Inspect again.",
        )
    check(
        a.data.get("text") == b.data.get("text") and a.label == b.label and a.watch == b.watch,
        "Inspect both versions on the same input.",
    )
    if inputs["project"] == "devops":
        check(
            a.data.get("jobs") == b.data.get("jobs") and a.data["result"] == b.data["result"],
            "The build changed.",
        )
    contexts = [prepare(t.project, t.data) for t in (a, b)]
    signature = digest(
        [left.pk, right.pk, a.signature, b.signature, inputs["key"], body.get("remember") is True]
    )
    reuse = None
    if body.get("reuse") is not None:
        run_id = body["reuse"]
        check(type(run_id) is int and 0 < run_id < 2**63, "Choose a saved baseline.")
        reuse = (
            history_for(ws, actor)
            .filter(pk=run_id, signature=a.signature, report__agent__id=left.pk)
            .first()
        )
        check(
            reuse and not reuse.report.get("selection"),
            "The saved baseline must match the same input, context and version.",
        )
        signature = digest([signature, run_id])
    return (
        (a, b),
        reuse,
        {
            "prompt_only": same,
            "contexts": contexts,
            "signature": signature,
            "budget": budget(),
            "calls": sum(1 + int(x.config["judge"]) for x in ([right] if reuse else [left, right])),
            "characters": [len(json.dumps(context)) for context in contexts],
        },
    )


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def playground(request):
    ws, actor = owner(request)
    if request.method == "GET":
        project = request.query_params.get("project")
        check(project in PROMPTS, "Choose a supported task.")
        return Response(
            {
                "inputs": available_inputs(ws, actor, project),
                "budget": budget(),
                "sources": [s for s in items(ws) if s["project"] == project],
            }
        )
    body = request.data
    check(isinstance(body, dict) and body.get("op") in ("preview", "pair"), "Inspect two versions.")
    tasks, reuse, preview = pair(ws, actor, body)
    if body["op"] == "preview":
        return Response(preview)
    check(
        body.get("signature") == preview["signature"],
        "Inspect both versions with the current input first.",
    )
    runs = []
    for index, task in enumerate(tasks):
        if index == 0 and reuse:
            runs.append(serialize(reuse))
            continue
        check(owner(request) == (ws, actor), "Reopen your private workspace.")
        record = process(ws, actor, task, body, guard=lambda: owner(request) == (ws, actor))
        runs.append(serialize(record))
    return Response({"runs": runs, "reused": bool(reuse)})
