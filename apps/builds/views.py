from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.console.views import scope

from . import services


def pk(value):
    if isinstance(value, str) and value.isascii() and value.isdigit() and len(value) <= 19:
        value = int(value)
    if type(value) is not int or not 0 < value < 2**63:
        raise ValidationError({"detail": "Select a repository or run from this workspace."})
    return value


def monitor(watch):
    return {
        "id": watch.pk,
        "repo": watch.repo,
        "managed": watch.managed,
        "synced": watch.synced,
        "error": watch.error,
        "available": watch.available,
    }


def summary(b, detail=False):
    data = {
        "id": b.pk,
        "uid": b.uid,
        "number": b.number,
        "attempt": b.attempt,
        "workflow": b.workflow,
        "branch": b.branch,
        "sha": b.sha,
        "event": b.event,
        "state": b.state,
        "conclusion": b.conclusion,
        "created": b.created,
        "started": b.started,
        "updated": b.updated,
        "queue": max(0, int((b.started - b.created).total_seconds())) if b.started else None,
        "duration": max(0, int((b.updated - b.started).total_seconds()))
        if b.started and b.state == "completed"
        else None,
        "review": b.review,
        "version": b.version,
        "inspected": b.inspected,
    }
    if detail:
        data.update(
            {
                "jobs": b.jobs,
                "total": b.total_jobs,
                "note": b.note,
                "reviewer": b.reviewer,
                "repo": b.watch.repo,
            }
        )
    return data


def dashboard(ws, params):
    if "run" in params:
        return summary(services.find(ws, pk(params["run"])), True)
    watches = services.visible(ws).order_by("repo")
    selected = (
        get_object_or_404(watches, pk=pk(params["watch"])) if "watch" in params else watches.first()
    )
    return {
        "watches": [monitor(m) for m in watches],
        "allowed": services.allowed(ws),
        "managed": services.managed(ws),
        "watch": monitor(selected) if selected else None,
        "items": [
            summary(r)
            for r in selected.builds.defer("jobs", "note").order_by("-updated", "-attempt", "-pk")[
                :100
            ]
        ]
        if selected
        else [],
    }


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def builds(request):
    ws, role, actor = scope(request)
    if request.method == "GET":
        return Response(dashboard(ws, request.query_params))
    if role in ("viewer", "snapshot"):
        raise PermissionDenied()
    data = request.data
    if not isinstance(data, dict):
        raise ValidationError({"detail": "Choose a GitHub Actions operation."})
    op = data.get("op")
    if op in ("connect", "sync"):
        if op == "connect" and role not in ("demo", "manager"):
            raise PermissionDenied("Only managers can connect repositories here.")
        repo = (
            data.get("repo")
            if op == "connect"
            else get_object_or_404(services.visible(ws), pk=pk(data.get("watch"))).repo
        )
        watch = services.sync(ws, actor, repo)
        return Response({"watch": watch.pk, "synced": watch.synced})
    if op in ("review", "inspect"):
        build = services.find(ws, pk(data.get("run")))
        item = (
            services.review(ws, actor, build, data)
            if op == "review"
            else services.inspect(ws, build)
        )
        return Response(summary(item, True))
    raise ValidationError({"detail": "Choose connect, sync, inspect or review."})
