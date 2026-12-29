import json

from django.conf import settings
from django.core.serializers.json import DjangoJSONEncoder
from django.http import StreamingHttpResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import APIException
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.investigations.providers import configured

from . import handoffs
from .access import focused_run, history_for, owner, task_history
from .contracts import PROMPTS, prepare
from .execution import inspect, process, process_stages
from .profiles import models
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
        **({"simulated": True} if settings.RELAY_EXAMPLES else {}),
    }


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def projects(request):
    ws, actor = owner(request)
    history = history_for(ws, actor)
    if request.method == "GET":
        history = task_history(request, history)
        focused = focused_run(request, history)
        page = list(history[:60])
        if focused and focused not in page:
            page.append(focused)
        provider = configured()
        return Response(
            {
                "prompts": PROMPTS,
                "items": items(ws),
                "history": [serialize(r) for r in page],
                "model": provider.model,
                "models": models(),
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
        run = get_object_or_404(history, pk=pk)
        receipt = deliver(run)
        handoffs.monitor(ws, run.source)
        return Response(receipt)
    task = inspect(ws, actor, body)
    if body.get("op") == "inspect":
        return Response({"data": prepare(task.project, task.data), "signature": task.signature})
    check(
        body.get("op") in ("run", "stream") and body.get("signature") == task.signature,
        "Inspect the current input before sending it to Gemini.",
    )

    def guard():
        return owner(request) == (ws, actor)

    if body["op"] == "stream":
        events = process_stages(ws, actor, task, body, guard=guard)
        response = StreamingHttpResponse(lines(events), content_type="application/x-ndjson")
        response["Cache-Control"] = "no-store"
        response["X-Accel-Buffering"] = "no"
        return response
    return Response(serialize(process(ws, actor, task, body, guard=guard)))


def lines(events):
    while True:
        try:
            event = next(events)
        except StopIteration as done:
            yield json.dumps({"run": serialize(done.value)}, cls=DjangoJSONEncoder) + "\n"
            return
        except APIException as error:
            detail = error.detail
            message = detail.get("detail") if isinstance(detail, dict) else detail
            yield json.dumps({"error": str(message or "Run failed.")}) + "\n"
            return
        yield json.dumps(event) + "\n"
