"""Group one latest delivery and verdict per enquiry. Never count retries as demand."""

from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.response import Response

from .selectors import REVIEW, InboxQuery, scoped_rows, summary
from .views import api, scope


def workload(rows, now):
    active = rows.filter(incident__status="open")
    unacknowledged = Q(incident__acknowledged_at__isnull=True)
    late = Q(incident__due_at__lte=now) & unacknowledged
    work = active.aggregate(
        open=Count("pk"),
        overdue=Count("pk", filter=late),
        acknowledged=Count("pk", filter=~unacknowledged),
        unassigned=Count("pk", filter=Q(incident__owner="")),
        critical=Count("pk", filter=Q(incident__priority="critical")),
    )
    owners = (
        active.values("incident__owner")
        .annotate(count=Count("pk"), overdue=Count("pk", filter=late))
        .order_by("-count", "incident__owner")[:20]
    )
    next_cases = (
        active.filter(unacknowledged, incident__due_at__isnull=False)
        .select_related("incident")
        .order_by("incident__due_at", "pk")[:5]
    )
    return {
        "work": work,
        "owners": [
            {"owner": item["incident__owner"], "count": item["count"], "overdue": item["overdue"]}
            for item in owners
        ],
        "next": [
            {**summary(row), "due": row.incident.due_at, "priority": row.incident.priority}
            for row in next_cases
        ],
    }


@api
def overview(request):
    ws, _, _ = scope(request)
    params = InboxQuery(data=request.query_params)
    params.is_valid(raise_exception=True)
    rows = scoped_rows(ws, {**params.validated_data, "q": ""})
    now = timezone.now()
    data = (
        rows.order_by("transport", "outcome").values("transport", "outcome").annotate(n=Count("pk"))
    )
    flows = [
        {
            "attempt": item["transport"] or "unreported",
            "status": item["outcome"],
            "count": item["n"],
        }
        for item in data
    ]
    groups = (
        rows.exclude(outcome__in=["verified", "pending"])
        .values("outcome", "verdict")
        .annotate(n=Count("pk"))
        .order_by("-n", "verdict")
    )
    return Response(
        {
            "time": ws.snapshot_at or now,
            "period": params.validated_data["period"],
            "branch": params.validated_data["branch"],
            "total": sum(i["count"] for i in flows),
            "silent": sum(
                i["count"] for i in flows if i["attempt"] == "success" and i["status"] in REVIEW
            ),
            "warnings": sum(
                i["count"]
                for i in flows
                if i["attempt"] in ("timeout", "error") and i["status"] == "verified"
            ),
            "flows": flows,
            "reasons": [
                {"status": item["outcome"], "reason": item["verdict"], "count": item["n"]}
                for item in groups
            ],
            **(
                workload(rows, now)
                if not ws.snapshot_at
                else {"work": None, "owners": [], "next": []}
            ),
        }
    )
