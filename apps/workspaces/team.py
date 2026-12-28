"""Grant existing accounts access without creating identities or sending invitations."""

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, F
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.incidents.models import Activity, Incident
from apps.operations.models import WorkspaceEvent
from apps.verification.errors import Stale

from .models import Membership, Workspace

ROLES = ("viewer", "operator", "reviewer")


def roster(ws, role):
    if ws.snapshot_at:
        return {"members": []}
    cases = Incident.objects.filter(enquiry__workspace=ws, status="open")
    counts = dict(cases.values("owner").annotate(n=Count("pk")).values_list("owner", "n"))
    rules = dict(
        ws.rules.filter(enabled=True)
        .values("owner")
        .annotate(n=Count("pk"))
        .order_by()
        .values_list("owner", "n")
    )
    if ws.sandbox and not ws.training:
        members = [
            {"id": i, "username": "Demo " + r, "role": r, "active": True, "version": 1}
            for i, r in enumerate(("operator", "reviewer"), 1)
        ]
    else:
        entries = (
            Membership.objects.filter(workspace=ws)
            .select_related("user")
            .order_by("user__username")
        )
        if role != "manager":
            entries = entries.filter(active=True, user__is_active=True)
        members = [
            {
                "id": m.pk,
                "username": m.user.username,
                "role": m.role,
                "active": m.active and m.user.is_active,
                "disabled": not m.user.is_active,
                "version": m.version,
            }
            for m in entries
        ]
    for member in members:
        member["assigned"] = counts.get(member["username"], 0)
        member["routes"] = rules.get(member["username"], 0)
    return {"members": members}


def release(ws, actor, username):
    cases = Incident.objects.select_for_update(of=("self",)).filter(
        enquiry__workspace=ws, status="open", owner=username
    )
    affected = list(cases.order_by("pk").values_list("pk", "enquiry_id"))
    Incident.objects.filter(pk__in=[case for case, _ in affected]).update(
        owner="", version=F("version") + 1
    )
    Activity.objects.bulk_create(
        [
            Activity(
                enquiry_id=pk,
                actor=actor,
                action=f"Released assignment · access changed for {username}",
            )
            for _, pk in affected
        ]
    )
    paused = ws.rules.filter(enabled=True, owner=username).update(
        enabled=False, version=F("version") + 1
    )
    return len(affected), paused


def persist(member, actor, operation):
    member.save()
    released = paused = 0
    if member.role == "viewer" or not member.active:
        released, paused = release(member.workspace, actor, member.user.username)
    WorkspaceEvent.objects.create(
        workspace=member.workspace,
        actor=actor,
        action=f"{operation} · {member.user.username} · {member.role} · {released} released · {paused} rules paused",
    )
    return {"id": member.pk, "version": member.version, "released": released, "paused": paused}


@transaction.atomic
def manage(ws, role, actor, data):
    if role != "manager" or (ws.sandbox and not ws.training) or ws.snapshot_at:
        raise PermissionDenied()
    Workspace.objects.select_for_update().get(pk=ws.pk)
    members = Membership.objects.filter(workspace=ws)
    if not members.filter(
        user__username=actor, user__is_active=True, active=True, role="manager"
    ).exists():
        raise PermissionDenied()
    operation = data.get("operation")
    if operation in ("add", "role") and data.get("role") not in ROLES:
        raise ValidationError({"detail": "Choose a viewer, operator or reviewer."})
    if operation == "add":
        name = data.get("username")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 150 or not name.isprintable():
            raise ValidationError({"detail": "Enter an existing username."})
        user = get_user_model().objects.filter(username=name.strip(), is_active=True).first()
        if not user or members.filter(user=user).exists():
            raise ValidationError({"detail": "Choose an active account outside this workspace."})
        return persist(
            Membership(workspace=ws, user=user, role=data["role"]), actor, "Granted access"
        )
    if not all(type(data.get(k)) is int and 0 < data[k] < 2**63 for k in ("id", "version")):
        raise Stale()
    member = (
        members.select_for_update(of=("self",))
        .select_related("user")
        .filter(pk=data["id"], version=data["version"])
        .first()
    )
    if not member:
        raise Stale()
    if member.user.username == actor or member.role == "manager" or not member.user.is_active:
        raise PermissionDenied()
    if operation == "role" and member.active:
        member.role = data["role"]
        event = "Changed role"
    elif operation == "suspend" and member.active:
        member.active = False
        event = "Suspended access"
    elif operation == "restore" and not member.active:
        member.active = True
        event = "Restored access"
    else:
        raise ValidationError({"detail": "Choose an action for the current access state."})
    member.version += 1
    return persist(member, actor, event)
