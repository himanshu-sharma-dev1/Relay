from django.conf import settings
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.builds.services import visible
from apps.console.views import scope
from apps.investigations.providers import Unavailable, configured
from apps.workspaces.personal import ACTOR

from .contracts import PROMPTS
from .runtime import execute
from .sources import check, deliver, items, source


def owner(request):
    if (
        not settings.RELAY_PERSONAL
        or settings.DEMO
        or request.META.get("REMOTE_ADDR") != "127.0.0.1"
        or request.get_host().split(":")[0] != "127.0.0.1"
    ):
        raise PermissionDenied()
    ws, role, actor = scope(request)
    if role != "manager" or actor != ACTOR or ws.source != settings.RELAY_ACTIONS_SOURCE:
        raise PermissionDenied()
    return ws, actor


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
    history = ws.project_runs.filter(Q(watch__isnull=True) | Q(watch__in=visible(ws)), actor=actor)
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
    project = body.get("project")
    check(isinstance(project, str) and project in PROMPTS, "Select a project.")
    watch, data, label, signature = source(ws, project, body.get("key"), body.get("text"))
    if body.get("op") == "inspect":
        return Response({"data": data, "signature": signature})
    check(
        body.get("op") == "run" and body.get("signature") == signature,
        "Inspect the current input before sending it to Gemini.",
    )
    prompt = body.get("prompt", PROMPTS[project])
    check(
        isinstance(prompt, str) and prompt.strip() and len(prompt) <= 1200,
        "Use a prompt of up to 1,200 characters.",
    )
    try:
        model, report = execute(project, data, prompt, body.get("judge") is True)
    except Unavailable as exc:
        raise ValidationError({"detail": str(exc)}) from None
    if owner(request) != (ws, actor) or (watch and not visible(ws).filter(pk=watch.pk).exists()):
        raise PermissionDenied()
    record = ws.project_runs.create(
        actor=actor,
        project=project,
        source=label,
        model=model,
        watch=watch,
        prompt=prompt,
        signature=signature,
        report=report,
    )
    return Response(serialize(record))
