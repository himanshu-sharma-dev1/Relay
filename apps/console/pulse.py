"""Recent handoffs and explicit, bounded synthetic traffic for the control room."""

from uuid import UUID

from django.db import transaction
from django.db.models import Count, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.incidents.models import Incident
from apps.operations.models import WorkspaceEvent
from apps.verification.errors import Stale
from apps.verification.models import Observation
from apps.verification.scenarios import fixtures, materialize
from apps.verification.selectors import rows_with_outcome
from apps.workspaces.models import Workspace

from .selectors import summary, totals
from .views import scope

PATTERNS = {
    "healthy": ("happy-path", "repeated-observation", "happy-path", "timeout-after-commit"),
    "routing": ("wrong-branch", "no-owner"),
    "outage": ("disconnected-provider", "partial-match", "stale-snapshot"),
    "mixed": (
        "happy-path",
        "wrong-branch",
        "happy-path",
        "two-jobs",
        "happy-path",
        "assignment-pending",
        "deadline-reached",
        "disconnected-provider",
        "happy-path",
        "no-owner",
        "timeout-after-commit",
        "happy-path",
    ),
}
BRANCHES = ("east", "north", "south", "west")


def feed(ws):
    now = timezone.now()
    rows = rows_with_outcome(ws)
    latest = Observation.objects.filter(enquiry_id=OuterRef("pk")).order_by("-revision")
    recent = (
        rows.select_related("incident", "snapshot")
        .defer("snapshot__jobs")
        .annotate(
            last_activity=Coalesce("checked", "received_at"),
            latency=Subquery(latest.values("duration_ms")[:1]),
            reader=Subquery(latest.values("adapter")[:1]),
            issue=Subquery(latest.values("issue")[:1]),
        )
        .order_by("-last_activity", "-pk")
    )
    items = []
    for row in recent[:180]:
        snap = getattr(row, "snapshot", None)
        case = getattr(row, "incident", None)
        open_case = case and case.status == "open"
        items.append(
            {
                **summary(row),
                "at": row.last_activity,
                "latency": row.latency,
                "reader": row.reader,
                "issue": row.issue,
                "age": snap.age_seconds
                if snap
                else max(
                    0,
                    int(
                        ((ws.snapshot_at or row.checked or now) - row.submitted_at).total_seconds()
                    ),
                ),
                "due": case.due_at
                if open_case and not case.acknowledged_at and not ws.snapshot_at
                else None,
                "priority": case.priority if open_case else None,
                "phase": case.phase if open_case else None,
            }
        )
    work = Incident.objects.filter(enquiry__workspace=ws, status="open").aggregate(
        open=Count("pk"),
        overdue=Count("pk", filter=Q(due_at__lte=now, acknowledged_at__isnull=True)),
        critical=Count("pk", filter=Q(priority="critical")),
    )
    counts = totals(rows)
    return {
        "items": items,
        "total": counts["all"],
        "counts": counts,
        "time": ws.snapshot_at or now,
        "recorded": ws.delivery_set.count(),
        "checks": Observation.objects.filter(enquiry__workspace=ws).count(),
        "conflicts": ws.conflict_set.count(),
        **work,
    }


@transaction.atomic
def burst(ws, actor, data):
    if not isinstance(data, dict):
        raise ValidationError({"detail": "Choose a traffic pattern and count."})
    try:
        token = UUID(str(data.get("token"))).hex
    except ValueError:
        raise ValidationError({"detail": "Invalid traffic run reference."}) from None
    pattern, count = data.get("pattern"), data.get("count")
    if (
        not isinstance(pattern, str)
        or pattern not in PATTERNS
        or type(count) is not int
        or not 1 <= count <= 50
    ):
        raise ValidationError({"detail": "Choose a supported pattern and 1 to 50 cases."})
    Workspace.objects.select_for_update().get(pk=ws.pk)
    run = "burst-" + token
    prior = ws.enquiry_set.filter(run=run)
    if prior.exists():
        if prior.count() != count or prior.exclude(deliveries__digest=pattern).exists():
            raise Stale()
        return {"created": 0}
    if ws.enquiry_set.count() + count > 1500:
        raise ValidationError(
            {
                "detail": "This simulation is full. Use an empty sandbox before sending another batch."
            }
        )
    samples = {row["case_id"]: row for row in fixtures()}
    for i in range(count):
        sequence = PATTERNS[pattern]
        sample = samples[sequence[i % len(sequence)]]
        branch = BRANCHES[(int(token[:2], 16) + i + i // len(BRANCHES)) % len(BRANCHES)]
        jobs = [
            {
                **j,
                "branch": branch
                if j["branch"] == sample["branch"]
                else ("west" if branch != "west" else "north"),
            }
            for j in sample["jobs"]
        ]
        materialize(
            ws,
            {**sample, "branch": branch, "jobs": jobs},
            f"SIM-{token[:12].upper()}-{i + 1:02d}",
            run=run,
            digest=pattern,
        )
    WorkspaceEvent.objects.create(
        workspace=ws, actor=actor, action=f"Injected {count} synthetic handoffs · {pattern}"
    )
    return {"created": count}


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def pulse(request):
    ws, role, actor = scope(request)
    if request.method == "GET":
        return Response(feed(ws))
    if role in ("viewer", "snapshot") or not ws.synthetic:
        raise PermissionDenied()
    return Response(burst(ws, actor, request.data))
