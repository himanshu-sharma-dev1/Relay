"""User-scoped evidence traces. Never store the raw chat message."""

from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.builds.services import visible
from apps.console.views import scope
from apps.investigations.providers import configured, permitted

from .intents import RECIPES, resolve
from .models import Investigation


def record(value):
    return {"id": value.pk, "created": value.created_at, **value.payload}


def catalog(ws, actor, params):
    provider = configured() if permitted(ws) else None
    history = ws.investigations.filter(
        Q(watch__isnull=True) | Q(watch__in=visible(ws)), actor=actor
    )
    if "run" in params:
        key = params["run"]
        if not key.isascii() or not key.isdigit() or len(key) > 19 or int(key) >= 2**63:
            raise ValidationError({"detail": "Choose a saved investigation."})
        return record(get_object_or_404(history, pk=int(key)))
    return {
        "provider": provider.name if provider else None,
        "model": provider.model if provider else None,
        "available": bool(provider and provider.key),
        "builds": visible(ws).exists(),
        "recipes": [
            {"key": key, "name": value.title, "tools": [value.first, *value.choices]}
            for key, value in RECIPES.items()
        ],
        "history": [
            {
                "id": v.pk,
                "title": v.payload["title"],
                "created": v.created_at,
                "mode": v.payload["mode"],
                "ms": v.payload["ms"],
                "tools": len(v.payload["trace"]),
                "tokens": v.payload["tokens"],
            }
            for v in history[:30]
        ],
    }


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def assistant(request):
    ws, role, actor = scope(request)
    if request.method == "GET":
        return Response(catalog(ws, actor, request.query_params))
    from .graph import investigate

    ctx = resolve(ws, actor, request.data)
    hosted = request.data.get("mode") == "hosted" and role not in ("viewer", "snapshot")
    result = investigate(ctx, hosted)
    # Membership and provider scope can change while the hosted planner is waiting.
    if scope(request) != (ws, role, actor):
        raise PermissionDenied()
    watched = (
        ctx.watch
        if any(
            s["tool"]
            in ("read_build", "read_failures", "inspect_jobs", "compare_runs", "build_totals")
            for s in result["trace"]
        )
        else None
    )
    if watched and not visible(ws).filter(pk=watched.pk).exists():
        raise PermissionDenied()
    if role in ("viewer", "snapshot"):
        return Response({"id": None, "created": None, **result})
    return Response(
        record(
            Investigation.objects.create(
                workspace=ws, watch=watched, actor=actor, intent=ctx.intent, payload=result
            )
        )
    )
