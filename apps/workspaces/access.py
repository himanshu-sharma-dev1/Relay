"""Membership resolution is per request. Switching tabs cannot switch a write target."""

from django.db.models import Q
from rest_framework.exceptions import PermissionDenied

from .models import Membership


def access(user):
    return (
        Membership.objects.filter(
            Q(workspace__sandbox=False) | Q(workspace__training=True),
            user=user,
            user__is_active=True,
            active=True,
            workspace__snapshot_at__isnull=True,
        )
        .select_related("workspace")
        .order_by("pk")
    )


def membership(request):
    if not request.user.is_authenticated:
        raise PermissionDenied()
    choices = access(request.user)
    header = request.headers.get("X-Relay-Workspace")
    if header is not None:
        if not (
            1 <= len(header) <= 19
            and header.isascii()
            and header.isdigit()
            and 0 < int(header) < 2**63
        ):
            raise PermissionDenied()
        choices = choices.filter(workspace_id=int(header))
    elif request.method not in ("GET", "HEAD", "OPTIONS") and choices.count() > 1:
        raise PermissionDenied("Specify your workspace before making a change.")
    selected = choices.first()
    if not selected:
        raise PermissionDenied()
    return selected.workspace, selected.role, request.user.username


def options(user):
    return [{"id": m.workspace_id, "name": m.workspace.name, "role": m.role} for m in access(user)]
