"""Loopback intake and due slots can queue work. Only the signed-in owner can run it."""

import secrets
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.gateway.access import fingerprint
from apps.projects.sources import check
from apps.workspaces.models import Membership
from apps.workspaces.personal import ACTOR

from .models import Trigger
from .planning import new_run, normalize


def active(ws):
    return (
        settings.RELAY_PERSONAL
        and not settings.DEMO
        and ws.source == settings.RELAY_ACTIONS_SOURCE
        and Membership.objects.filter(
            workspace=ws, user__username=ACTOR, user__is_active=True, role="manager", active=True
        ).exists()
    )


@transaction.atomic
def enable(ws, edition, actor, body):
    node = edition.nodes[0]
    kind = node["kind"]
    check(kind in ("webhook", "schedule"), "Save a webhook or schedule trigger first.")
    row = edition.triggers.create(actor=actor, kind=kind, active=False)
    info = {"id": row.pk}
    if kind == "webhook":
        secret = "wf_" + secrets.token_urlsafe(32)
        row.digest = fingerprint(secret)
        info["secret"] = secret
    else:
        row.seed = normalize(ws, edition, body.get("input"))
        row.due = timezone.now() + timedelta(minutes=node["config"]["minutes"])
        info["due"] = row.due
    row.active = True
    row.save()
    response = Response(info)
    response["Cache-Control"] = "no-store"
    return response


@transaction.atomic
def due(ws, actor):
    if not active(ws):
        raise PermissionDenied()
    now = timezone.now()
    schedules = (
        Trigger.objects.select_for_update()
        .select_related("edition")
        .filter(
            active=True, kind="schedule", actor=actor, edition__workflow__workspace=ws, due__lte=now
        )
        .order_by("due")[:30]
    )
    queued = []
    for row in schedules:
        key = "slot-" + str(int(row.due.timestamp()))
        item, _ = new_run(row.edition, actor, key, row.seed, row)
        queued.append(item.pk)
        interval = timedelta(minutes=row.edition.nodes[0]["config"]["minutes"])
        row.due += interval * ((now - row.due) // interval + 1)
        row.save(update_fields=["due"])
    return queued


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@transaction.atomic
def webhook(request):
    value = request.headers.get("Authorization", "")
    if (
        request.META.get("REMOTE_ADDR") != "127.0.0.1"
        or request.get_host().split(":")[0] != "127.0.0.1"
        or not value.startswith("Bearer wf_")
        or len(value) > 100
    ):
        raise PermissionDenied()
    row = (
        Trigger.objects.select_for_update()
        .select_related("edition__workflow__workspace")
        .filter(active=True, actor=ACTOR, kind="webhook", digest=fingerprint(value[7:]))
        .first()
    )
    if not row or not active(row.edition.workflow.workspace):
        raise PermissionDenied()
    body = request.data
    check(
        isinstance(body, dict) and set(body) == {"request_id", "input"},
        "Provide a request ID and input.",
    )
    source = normalize(row.edition.workflow.workspace, row.edition, body["input"])
    run, created = new_run(row.edition, row.actor, body["request_id"], source, row)
    return Response(
        {
            "id": run.pk,
            "state": run.state,
            "correlation": run.correlation,
            "duplicate": not created,
        },
        status=202 if created else 200,
    )
