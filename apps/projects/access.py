from django.conf import settings
from django.db.models import Q
from rest_framework.exceptions import PermissionDenied

from apps.builds.services import visible
from apps.console.views import scope
from apps.workspaces.personal import ACTOR


def history_for(ws, actor):
    return ws.project_runs.filter(Q(watch__isnull=True) | Q(watch__in=visible(ws)), actor=actor)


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
