from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.investigations.providers import configured

from .access import history_for, owner
from .contracts import PROMPTS
from .execution import inspect, process
from .sources import check, deliver, items


def serialize(run):
    return {
        "id": run.pk,
        "project": run.project,
        "source": run.source,
        "created": run.created,
        "model": run.model,
        "prompt": run.prompt,
        "group": run.signature[:16],
        **run.report,
    }


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def projects(request):
    ws, actor = owner(request)
    history = history_for(ws, actor)
    if request.method == "GET":
        provider = configured()
        return Response(
            {
                "prompts": PROMPTS,
                "items": items(ws),
                "history": [serialize(r) for r in history[:60]],
                "model": provider.model,
                "ready": bool(provider.key),
            }
        )
    body = request.data
    check(isinstance(body, dict), "Provide a project request.")
    if body.get("op") == "return":
        pk = body.get("id")
        check(
            type(pk) is int and 0 < pk < 2**63 and body.get("confirmed") is True,
            "Confirm this draft first.",
        )
        return Response(deliver(get_object_or_404(history, pk=pk)))
    task = inspect(ws, actor, body)
    if body.get("op") == "inspect":
        return Response({"data": task.data, "signature": task.signature})
    check(
        body.get("op") == "run" and body.get("signature") == task.signature,
        "Inspect the current input before sending it to Gemini.",
    )
    record = process(ws, actor, task, body, guard=lambda: owner(request) == (ws, actor))
    return Response(serialize(record))
