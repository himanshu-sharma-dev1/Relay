from uuid import uuid4

from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.db.models import Prefetch
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, render
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_POST
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.console.imports import enabled
from apps.incidents.models import Activity, Incident
from apps.ingestion.models import Enquiry
from apps.investigations.services import investigate
from apps.recovery.services import Stale, eligible, preview, review
from apps.verification.models import Observation
from apps.verification.scenarios import seed
from apps.verification.services import inspect_snapshot
from apps.verification.simulation import simulate
from apps.workspaces.models import Membership, Workspace


@ensure_csrf_cookie
def index(request):
    if not settings.DEMO and not request.user.is_authenticated:
        return login_required(index, login_url="/accounts/login/")(request)
    return render(request, "index.html")


@require_POST
@csrf_protect
@transaction.atomic
def start(request):
    if not settings.DEMO:
        return JsonResponse({}, status=403)
    previous = request.session.get("sandbox")
    if previous:
        Workspace.objects.filter(pk=previous, sandbox=True).delete()
    ws = Workspace.objects.create(name="Eastside Services", source=uuid4().hex, sandbox=True)
    seed(ws)
    request.session["sandbox"] = ws.pk
    return JsonResponse({"workspace": ws.pk})


def scope(request):
    if enabled() and request.session.get("csv"):
        ws = get_object_or_404(
            Workspace, pk=request.session["csv"], source__startswith="csv-", sandbox=False
        )
        return ws, "snapshot", "Local operator"
    if settings.DEMO:
        ws = get_object_or_404(Workspace, pk=request.session.get("sandbox"), sandbox=True)
        return ws, "demo", "Demo operator"
    if not request.user.is_authenticated:
        raise PermissionDenied()
    membership = (
        Membership.objects.filter(user=request.user, workspace__sandbox=False)
        .select_related("workspace")
        .first()
    )
    if not membership:
        raise PermissionDenied()
    return membership.workspace, membership.role, request.user.username


def api(view):
    return csrf_protect(api_view(["GET"])(permission_classes([AllowAny])(view)))


def summary(row):
    obs = row.latest[0] if row.latest else None
    return {
        "id": row.pk,
        "key": row.external_id,
        "revision": obs.revision if obs else 0,
        "branch": row.branch,
        "scenario": row.scenario,
        "status": obs.status if obs else "pending",
        "reason": obs.reason if obs else "Waiting for first check.",
        "submitted": row.submitted_at,
        "owner": row.incident.owner if hasattr(row, "incident") else "",
    }


@api
def inbox(request):
    if (
        settings.DEMO
        and not (enabled() and request.session.get("csv"))
        and not Workspace.objects.filter(pk=request.session.get("sandbox"), sandbox=True).exists()
    ):
        return Response({"initialize": True})
    ws, role, actor = scope(request)
    rows = (
        ws.enquiry_set.select_related("incident")
        .prefetch_related(
            Prefetch(
                "observations",
                queryset=Observation.objects.order_by("-revision")[:1],
                to_attr="latest",
            )
        )
        .order_by("-pk")
    )
    return Response(
        {
            "workspace": ws.name,
            "importEnabled": enabled(),
            "connection": "CSV snapshot"
            if role == "snapshot"
            else "Simulator"
            if ws.sandbox
            else "HubSpot"
            if ws.source == settings.RELAY_HUBSPOT_SOURCE
            else "HTTP CRM"
            if ws.source in settings.RELAY_CRM_URLS
            else "No CRM configured",
            "role": role,
            "actor": actor,
            "total": rows.count(),
            "rows": [summary(row) for row in rows[:200]],
        }
    )


@api
def detail(request, pk):
    ws, role, actor = scope(request)
    row = get_object_or_404(Enquiry, pk=pk, workspace=ws)
    obs = row.observations.last()
    plan = (
        obs.plans.filter(state="proposed", expires_at__gt=timezone.now()).first() if obs else None
    )
    return Response(
        {
            "id": row.pk,
            "revision": obs.revision if obs else 0,
            "jobs": obs.jobs if obs else [],
            "complete": obs.complete if obs else False,
            "fresh": obs.fresh if obs else False,
            "attempts": list(row.deliveries.values("event_id", "attempt", "received_at")),
            "history": list(row.activity.values("actor", "action", "created_at")),
            "observations": list(
                row.observations.values("revision", "status", "reason", "captured_at")[:100]
            ),
            "report": obs.reports.order_by("-pk").values_list("payload", flat=True).first()
            if obs
            else None,
            "canFix": eligible(row, obs),
            "plan": {
                "id": plan.pk,
                "owner": plan.new_owner,
                "expires": plan.expires_at,
                "target": plan.target,
            }
            if plan
            else None,
        }
    )


@api_view(["POST"])
@permission_classes([AllowAny])
@csrf_protect
def action(request, pk, operation):
    ws, role, actor = scope(request)
    row = get_object_or_404(Enquiry, pk=pk, workspace=ws)
    if role == "viewer" or (role == "snapshot" and operation != "investigate"):
        raise PermissionDenied()
    obs = row.observations.last()
    if (
        not isinstance(request.data, dict)
        or not obs
        or obs.revision != request.data.get("revision")
    ):
        raise Stale()
    if operation == "simulate":
        simulate(row, request.data.get("scenario"), obs.revision)
        return Response({"ok": True})
    if operation == "investigate":
        return Response(investigate(row, actor))
    if operation == "assign":
        with transaction.atomic():
            incident = get_object_or_404(
                Incident.objects.select_for_update(), enquiry=row, status="open"
            )
            incident.owner = actor
            incident.save()
            Activity.objects.create(enquiry=row, actor=actor, action="Assigned incident to self")
    elif operation == "preview":
        preview(row, obs.revision, actor)
    elif operation in ["approve", "cancel"]:
        if role != "demo":
            raise PermissionDenied()
        reason = request.data.get("reason")
        plan_id = request.data.get("plan")
        if (
            not isinstance(reason, str)
            or not 1 <= len(reason.strip()) <= 200
            or type(plan_id) is not int
        ):
            raise ValidationError({"detail": "Enter a review reason and select a valid plan."})
        review(row, plan_id, "Demo reviewer", reason.strip(), operation == "approve")
    elif operation == "recheck" and ws.sandbox:
        inspect_snapshot(row)
    else:
        raise ValidationError({"detail": "Unsupported action."})
    return Response({"ok": True})
