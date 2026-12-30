"""Browser-managed, single-purpose access for local clients."""

import hashlib
import secrets

from django.conf import settings
from django.db import transaction
from django.db.models import Count
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.projects.access import owner
from apps.projects.registry import get_revision
from apps.projects.sources import check
from apps.workspaces.models import Membership
from apps.workspaces.personal import ACTOR

from . import applications, data_checks
from .activity import activity
from .models import Grant
from .telemetry import recent


def fingerprint(key):
    return hashlib.sha256(key.encode()).hexdigest()


def enabled(grant):
    return not grant.revoked and (
        grant.kind in ("ingest", "check")
        or (
            grant.kind == "invoke"
            and grant.revision_id is not None
            and grant.revision.agent.published_id == grant.revision_id
        )
    )


def details(grant):
    v = grant.revision
    return {
        "id": grant.id,
        "name": grant.name,
        "target": grant.target,
        "kind": grant.kind,
        "application": grant.application_id,
        "checked": grant.checked,
        "enabled": enabled(grant),
        "agent": v.agent.name if v else None,
        "version": v.version if v else None,
        "task": v.agent.project if v else None,
        "revision": grant.revision_id,
    }


def issue(ws, body):
    name = body.get("name")
    check(isinstance(name, str) and 0 < len(name.strip()) <= 70, "Name this client.")
    kind = body.get("kind")
    check(kind in ("invoke", "ingest", "check"), "Select one permission.")
    revision = None
    target = body.get("target", "")
    projects = {"invoice": "invoice", "support": "assistant", "devops": "devops"}
    check(
        isinstance(target, str)
        and (
            target == ""
            or target in projects
            and kind == "invoke"
            and settings.RELAY_RETURN_READERS.get(target)
            and body.get("application")
        ),
        "Select a configured application reader.",
    )
    if kind == "invoke":
        revision = get_revision(ws, body.get("revision"))
        check(
            revision.agent.published_id == revision.pk
            and (
                revision.agent.project == projects[target]
                if target
                else revision.agent.project != "devops"
            ),
            "Publish a text agent before granting access.",
        )
        if target == "devops":
            check(
                not revision.config["tools"],
                "Use a build agent without tools. Build evidence comes from this application.",
            )
        if target == "support":
            check(
                "team" in revision.config["fields"] and "knowledge" in revision.config["tools"],
                "Support requires a team field and a knowledge document for citations.",
            )
    app = (
        applications.find(ws, body["application"]) if body.get("application") is not None else None
    )
    check(kind != "check" or app is not None, "Choose an application for your checks.")
    secret = "rly_" + secrets.token_urlsafe(32)
    grant = ws.grants.create(
        name=name.strip(),
        application=app,
        kind=kind,
        revision=revision,
        digest=fingerprint(secret),
        target=target,
    )
    response = Response({"id": grant.pk, "secret": secret, "application": grant.application_id})
    response["Cache-Control"] = "no-store"
    return response


@transaction.atomic
def connect(ws, body):
    """Register a caller and issue exactly one non-inference permission."""
    kind = body.get("kind")
    check(kind in ("check", "ingest"), "Choose data checks or traces.")
    if body.get("application") is None:
        app_id = applications.register(ws, body).data["id"]
    else:
        app_id = body["application"]
    app = applications.find(ws, app_id)
    label = "checks" if kind == "check" else "traces"
    return issue(ws, {"kind": kind, "name": f"{app.name[:55]} · {label}", "application": app.id})


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def developer(request):
    ws, actor = owner(request)
    if request.method == "GET":
        selected = request.query_params.get("grant")
        grant = None
        if selected is not None:
            check(
                selected.isascii()
                and selected.isdigit()
                and len(selected) <= 19
                and 0 < int(selected) < 2**63,
                "Choose a client.",
            )
            grant = get_object_or_404(ws.grants, pk=int(selected))
        requests, count = activity(ws, actor, grant, request.query_params)
        grants = (
            ws.grants.select_related("revision__agent")
            .annotate(
                calls=Count("requests", distinct=True),
                trace_count=Count("traces", distinct=True),
            )
            .order_by("-id")
        )
        check_counts = dict(
            ws.grants.filter(kind="check")
            .annotate(total=Count("data_checks"))
            .values_list("pk", "total")
        )
        return Response(
            {
                "applications": applications.portfolio(ws),
                "readers": [key for key, value in settings.RELAY_RETURN_READERS.items() if value],
                "clients": [
                    {
                        **details(g),
                        "created": g.created,
                        "last": g.last_used,
                        "revoked": g.revoked,
                        "records": check_counts.get(
                            g.id, g.calls if g.kind == "invoke" else g.trace_count
                        ),
                    }
                    for g in grants
                ],
                "traces": recent(ws, grant),
                "requests": requests,
                "request_count": count,
            }
        )
    body = request.data
    check(isinstance(body, dict), "Choose an access operation.")
    if body.get("op") == "preview":
        return data_checks.preview(body)
    if body.get("op") == "connect":
        return connect(ws, body)
    if body.get("op") == "application":
        return applications.register(ws, body)
    if body.get("op") == "assign":
        return applications.attach(ws, body)
    if body.get("op") == "issue":
        return issue(ws, body)
    key = body.get("id")
    check(
        body.get("op") == "revoke" and type(key) is int and 0 < key < 2**63,
        "Choose a client to revoke.",
    )
    grant = get_object_or_404(ws.grants, pk=key)
    ws.grants.filter(pk=grant.pk, revoked__isnull=True).update(revoked=timezone.now())
    return Response({"revoked": True})


def authenticate(request):
    value = request.headers.get("Authorization", "")
    if (
        not settings.RELAY_PERSONAL
        or settings.DEMO
        or request.META.get("REMOTE_ADDR") != "127.0.0.1"
        or request.get_host().split(":")[0] != "127.0.0.1"
        or not value.startswith("Bearer rly_")
        or len(value) > 100
    ):
        raise PermissionDenied()
    grant = (
        Grant.objects.select_related("revision__agent", "workspace")
        .filter(
            digest=fingerprint(value[7:]),
            workspace__source=settings.RELAY_ACTIONS_SOURCE,
            revoked__isnull=True,
        )
        .first()
    )
    if (
        not grant
        or not enabled(grant)
        or not Membership.objects.filter(
            workspace=grant.workspace,
            user__username=ACTOR,
            user__is_active=True,
            role="manager",
            active=True,
        ).exists()
    ):
        raise PermissionDenied("Client access is unavailable. Check the key and published version.")
    return grant
