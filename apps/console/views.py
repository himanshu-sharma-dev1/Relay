from uuid import uuid4

from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.http import HttpResponseRedirect, JsonResponse
from django.shortcuts import get_object_or_404, render
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_POST
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.connectors import lab
from apps.connectors.tasks import recheck
from apps.console.imports import enabled
from apps.console.selectors import inbox_data, workspace_data
from apps.incidents.services import triage
from apps.ingestion.models import Enquiry
from apps.investigations.services import investigate
from apps.recovery import lab as recovery_lab
from apps.recovery.services import Stale, eligible, preview, review
from apps.verification.scenarios import seed
from apps.verification.services import inspect_snapshot
from apps.verification.simulation import simulate
from apps.workspaces.access import membership, options
from apps.workspaces.models import Workspace


@ensure_csrf_cookie
def index(request):
    port = str(settings.RELAY_EXAMPLE_PORT) if settings.RELAY_EXAMPLES else "1654"
    if settings.RELAY_PERSONAL and request.get_host() == "localhost:" + port:
        return HttpResponseRedirect("http://127.0.0.1:" + port + request.get_full_path())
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
        Workspace.objects.filter(pk=previous, sandbox=True, training=False).delete()
    ws = Workspace.objects.create(name="Eastside Services", source=uuid4().hex, sandbox=True)
    seed(ws)
    request.session["sandbox"] = ws.pk
    return JsonResponse({"workspace": ws.pk})


def scope(request):
    if enabled() and request.session.get("csv"):
        ws = get_object_or_404(
            Workspace,
            pk=request.session["csv"],
            source__startswith="csv-",
            sandbox=False,
            snapshot_at__isnull=False,
        )
        return ws, "snapshot", "Local operator"
    if settings.DEMO:
        ws = get_object_or_404(
            Workspace, pk=request.session.get("sandbox"), sandbox=True, training=False
        )
        return ws, "demo", "Demo operator"
    return membership(request)


def api(view):
    return csrf_protect(api_view(["GET"])(permission_classes([AllowAny])(view)))


@api
def inbox(request):
    if (
        settings.DEMO
        and not (enabled() and request.session.get("csv"))
        and not Workspace.objects.filter(
            pk=request.session.get("sandbox"), sandbox=True, training=False
        ).exists()
    ):
        return Response({"initialize": True})
    ws, role, actor = scope(request)
    live = (not ws.sandbox or ws.training) and not ws.snapshot_at
    return Response(
        {
            **inbox_data(ws, role, actor, request.query_params),
            "workspaceId": ws.pk if live else None,
            "workspaces": options(request.user) if live else [],
        }
    )


@api_view(["POST"])
@permission_classes([AllowAny])
@csrf_protect
def handoff(request):
    ws, role, _ = scope(request)
    if role != "demo" or not isinstance(request.data, dict):
        raise PermissionDenied()
    return Response(lab.launch(ws, request.data.get("scenario")), status=201)


@api
def workspace(request):
    if settings.RELAY_PERSONAL and request.query_params.get("evidence") == "1":
        from apps.projects.access import owner
        from apps.projects.home import connections

        ws, actor = owner(request)
        return Response(
            {**workspace_data(ws, "manager", actor), "evidence": connections(ws, actor)}
        )
    return Response(workspace_data(*scope(request)))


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
            "jobs": [j for j in obs.jobs if j["enquiry_id"] == row.external_id] if obs else [],
            "adapter": obs.adapter if obs else "",
            "issue": obs.issue if obs else "",
            "rule": obs.rule_version if obs else None,
            "durationMs": obs.duration_ms if obs else None,
            "received": row.received_at,
            "captured": obs.captured_at if obs else None,
            "previousRead": row.observations.filter(fresh=True, complete=True)
            .order_by("-revision")
            .values_list("captured_at", flat=True)
            .first(),
            "complete": obs.complete if obs else False,
            "fresh": obs.fresh if obs else False,
            "attempts": list(row.deliveries.values("event_id", "attempt", "received_at")),
            "history": list(row.activity.values("actor", "action", "created_at")),
            "observations": list(
                row.observations.order_by("-revision").values(
                    "revision", "status", "reason", "captured_at", "issue"
                )[:100]
            ),
            "report": obs.reports.order_by("-pk").values_list("payload", flat=True).first()
            if obs
            else None,
            "canFix": eligible(row, obs),
            "lab": row.run == lab.RUN,
            "plan": {
                "id": plan.pk,
                "owner": plan.new_owner,
                "author": plan.proposed_by,
                "canReview": role == "demo"
                or (
                    ws.training
                    and role == "reviewer"
                    and plan.proposer_id is not None
                    and request.user.pk != plan.proposer_id
                ),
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
        or type(request.data.get("revision")) is not int
        or (obs.revision if obs else 0) != request.data.get("revision")
    ):
        raise Stale()
    if row.run == lab.RUN:
        if operation == "simulate":
            raise PermissionDenied()
        if operation == "recheck":
            recovery_lab.reconcile(row, request.data["revision"])
            return Response({"ok": True})
    if operation == "recheck" and not ws.sandbox:
        recheck(row, request.data["revision"])
        return Response({"ok": True})
    if not obs:
        raise Stale()
    if operation == "simulate":
        simulate(row, request.data.get("scenario"), obs.revision)
        return Response({"ok": True})
    if operation == "investigate":
        return Response(investigate(row, actor, obs.revision))
    if operation in ("assign", "release", "note"):
        triage(row, obs.revision, actor, operation, request.data.get("text"))
    elif operation == "preview":
        preview(row, obs.revision, actor, user=request.user if ws.training else None)
    elif operation in ["approve", "cancel"]:
        if role != "demo" and not (ws.training and role == "reviewer"):
            raise PermissionDenied()
        reason = request.data.get("reason")
        plan_id = request.data.get("plan")
        if (
            not isinstance(reason, str)
            or not 1 <= len(reason.strip()) <= 200
            or type(plan_id) is not int
        ):
            raise ValidationError({"detail": "Enter a review reason and select a valid plan."})
        if ws.training:
            review(row, plan_id, actor, reason.strip(), operation == "approve", user=request.user)
        else:
            reviewer = recovery_lab.review if row.run == lab.RUN else review
            reviewer(row, plan_id, "Demo reviewer", reason.strip(), operation == "approve")
    elif operation == "recheck" and ws.sandbox:
        inspect_snapshot(row)
    else:
        raise ValidationError({"detail": "Unsupported action."})
    return Response({"ok": True})
