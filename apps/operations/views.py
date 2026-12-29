from django.conf import settings
from django.db.models import F, OuterRef, Q, Subquery
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.console.views import scope
from apps.incidents.models import Activity
from apps.recovery.models import Plan
from apps.verification.models import Observation

from .board import board, bulk
from .routing import available_rules, operators, rules


def endpoint(handler):
    @api_view(["GET", "POST"])
    @permission_classes([AllowAny])
    @csrf_protect
    def view(request):
        ws, role, actor = scope(request)
        if request.method == "POST":
            if role in ("viewer", "snapshot"):
                raise PermissionDenied()
            if not isinstance(request.data, dict):
                raise ValidationError({"detail": "Expected a JSON object."})
        return Response(handler(ws, role, actor, request))

    return view


@endpoint
def incidents(ws, role, actor, request):
    if request.method == "POST":
        return bulk(ws, actor, request.data)
    return board(ws)


@endpoint
def routing(ws, role, actor, request):
    if request.method == "POST":
        return rules(ws, actor, request.data)
    return {"rules": available_rules(ws), "operators": operators(ws)}


@api_view(["GET"])
@permission_classes([AllowAny])
def activity(request):
    ws, _, _ = scope(request)
    q = request.query_params.get("q", "")[:120]
    conditions = Q(action__icontains=q) | Q(actor__icontains=q)
    case_events = Activity.objects.filter(enquiry__workspace=ws).filter(
        conditions | Q(enquiry__external_id__icontains=q)
    )
    events = ws.events.filter(conditions)
    case_items = list(
        case_events.order_by("-pk").values(
            "actor", "action", "created_at", "enquiry_id", key=F("enquiry__external_id")
        )[:300]
    )
    group = request.query_params.get("group", "")
    if group not in (
        "",
        "operations",
        "runs",
        "pipelines",
        "experiments",
        "access",
        "returns",
        "workflows",
    ):
        raise ValidationError({"detail": "Choose an activity group."})
    items = []
    total = 0
    if group in ("", "operations"):
        items = case_items + list(events.values("actor", "action", "created_at")[:300])
        total = events.count() + case_events.count()
    if settings.RELAY_PERSONAL and group != "operations":
        from apps.projects.access import owner
        from apps.projects.activity import timeline

        try:
            personal, actor = owner(request)
        except PermissionDenied:
            if group:
                raise
        else:
            additions, n = timeline(personal, actor, group, q)
            items += additions
            total += n
    return Response(
        {
            "items": sorted(items, key=lambda item: item["created_at"], reverse=True)[:300],
            "total": total,
        }
    )


@api_view(["GET"])
@permission_classes([AllowAny])
def approvals(request):
    ws, _, _ = scope(request)
    plans = (
        Plan.objects.filter(observation__enquiry__workspace=ws)
        .select_related("observation__enquiry")
        .annotate(
            latest=Subquery(
                Observation.objects.filter(enquiry_id=OuterRef("observation__enquiry_id"))
                .order_by("-revision")
                .values("pk")[:1]
            )
        )
        .order_by("-pk")
    )
    items = []
    for plan in plans[:200]:
        row = plan.observation.enquiry
        status = plan.state
        if status == "proposed":
            if plan.expires_at <= timezone.now():
                status = "expired"
            elif plan.latest != plan.observation_id:
                status = "superseded"
        items.append(
            {
                "id": plan.pk,
                "enquiry": row.pk,
                "key": row.external_id,
                "state": status,
                "owner": plan.new_owner,
                "revision": plan.observation.revision,
                "created": plan.created_at,
                "expires": plan.expires_at,
                "author": plan.proposed_by,
                "reviewer": plan.reviewed_by,
                "reason": plan.reason,
                "target": plan.target,
            }
        )
    return Response({"items": items, "total": plans.count()})


@endpoint
def team(ws, role, actor, request):
    from apps.workspaces.team import manage, roster

    if request.method == "POST":
        return manage(ws, role, actor, request.data)
    return roster(ws, role)
