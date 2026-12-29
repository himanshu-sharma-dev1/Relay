from django.conf import settings
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied

from apps.builds.services import visible
from apps.console.views import scope
from apps.workspaces.personal import ACTOR

from .contracts import PROMPTS
from .sources import check


def history_for(ws, actor):
    return ws.project_runs.filter(Q(watch__isnull=True) | Q(watch__in=visible(ws)), actor=actor)


def task_history(request, history):
    """Apply a task selection to an already authorized run ledger, before slicing."""
    task = request.query_params.get("task", "")
    check(not task or task in PROMPTS, "Choose a supported task.")
    return history.filter(project=task) if task else history


def focused_run(request, history):
    value = request.query_params.get("focus")
    if value is None:
        return None
    check(
        value.isascii() and value.isdigit() and len(value) <= 19 and 0 < int(value) < 2**63,
        "Choose a run.",
    )
    return get_object_or_404(history, pk=int(value))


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
