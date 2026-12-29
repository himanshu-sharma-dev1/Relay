"""Projections used by the inbox, workspace overview and connection inspector."""

from datetime import timedelta

from django.conf import settings
from django.db.models import Count, Max, Min, Q
from django.utils import timezone
from rest_framework import serializers

from apps.connectors.crm import adapter_name
from apps.investigations.models import Report
from apps.investigations.providers import mode
from apps.recovery.models import Plan
from apps.verification.models import Observation
from apps.verification.selectors import rows_with_outcome

from .imports import enabled

OUTCOMES = ("mismatch", "missing", "duplicate", "unknown", "pending", "verified")
REVIEW = OUTCOMES[:3]


class InboxQuery(serializers.Serializer):
    status = serializers.ChoiceField(choices=(*OUTCOMES, "all", "review", "mine"), default="all")
    period = serializers.ChoiceField(choices=("all", "24h", "7d", "30d"), default="all")
    branch = serializers.CharField(max_length=80, allow_blank=True, default="")
    q = serializers.CharField(max_length=180, allow_blank=True, default="")
    pin = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False)
    before = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False)
    limit = serializers.IntegerField(min_value=1, max_value=100, default=50)


def base(ws, role, actor):
    return {
        "workspace": ws.name,
        "role": role,
        "training": ws.training,
        "personal": settings.RELAY_PERSONAL,
        "examples": settings.RELAY_EXAMPLES,
        "actor": actor,
        "snapshotAt": ws.snapshot_at,
        "intelligence": mode(ws),
        "connection": "CSV snapshot"
        if ws.snapshot_at
        else "Simulator"
        if ws.sandbox
        else adapter_name(ws.source),
        "importEnabled": enabled(),
        "labEnabled": role == "demo" and settings.RELAY_N8N_LAB,
        "checkedAt": timezone.now(),
    }


def summary(row):
    return {
        "id": row.pk,
        "key": row.external_id,
        "branch": row.branch,
        "scenario": row.scenario,
        "revision": row.version,
        "status": row.outcome,
        "reason": row.verdict,
        "submitted": row.submitted_at,
        "owner": row.incident.owner
        if hasattr(row, "incident") and row.incident.status == "open"
        else "",
        "attempt": row.transport,
        "checked": row.checked,
        "nextCheck": row.next_check,
    }


def scoped_rows(ws, params):
    rows = rows_with_outcome(ws)
    if params["period"] != "all":
        days = {"24h": 1, "7d": 7, "30d": 30}[params["period"]]
        rows = rows.filter(
            submitted_at__gte=(ws.snapshot_at or timezone.now()) - timedelta(days=days)
        )
    if params["branch"]:
        rows = rows.filter(branch=params["branch"])
    if q := params["q"]:
        if q == "attempt:unreported":
            return rows.filter(transport__isnull=True)
        if q == "attempt:warning":
            return rows.filter(transport__in=["timeout", "error"])
        if q.startswith("reason:"):
            return rows.filter(verdict=q.removeprefix("reason:").strip())
        if q.startswith("assigned:"):
            return rows.filter(
                incident__status="open", incident__owner=q.removeprefix("assigned:").strip()
            )
        if q == "sla:overdue":
            return rows.filter(
                incident__status="open",
                incident__due_at__lte=timezone.now(),
                incident__acknowledged_at__isnull=True,
            )
        if q.startswith("attempt:"):
            return rows.filter(transport=q.removeprefix("attempt:").strip())
        rows = rows.filter(
            Q(external_id__icontains=q)
            | Q(scenario__icontains=q.replace(" ", "-"))
            | Q(branch__icontains=q)
            | Q(outcome__icontains=q)
            | Q(verdict__icontains=q)
            | Q(incident__owner__icontains=q)
        )
    return rows


def totals(rows):
    result = dict.fromkeys(OUTCOMES, 0)
    result.update(
        dict(rows.order_by().values("outcome").annotate(n=Count("pk")).values_list("outcome", "n"))
    )
    result["all"] = sum(result.values())
    result["review"] = sum(result[k] for k in REVIEW)
    return result


def inbox_data(ws, role, actor, query):
    parser = InboxQuery(data=query)
    parser.is_valid(raise_exception=True)
    params = parser.validated_data
    rows = scoped_rows(ws, params)
    counts = totals(rows)
    mine = Q(incident__owner=actor, incident__status="open")
    counts["mine"] = rows.filter(mine).count()
    folders = {name: counts[name] for name in ("all", "mine", "review")}
    if params["q"] or params["branch"] or params["period"] != "all":
        folders = rows_with_outcome(ws).aggregate(
            all=Count("pk"),
            mine=Count("pk", filter=mine),
            review=Count("pk", filter=Q(outcome__in=REVIEW)),
        )
    status = params["status"]
    if status == "mine":
        rows = rows.filter(mine)
    elif status == "review":
        rows = rows.filter(outcome__in=REVIEW)
    elif status != "all":
        rows = rows.filter(outcome=status)
    if before := params.get("before"):
        rows = rows.filter(pk__lt=before)
    limit = params["limit"]
    items = list(rows.select_related("incident").order_by("-pk")[: limit + 1])
    pinned = None
    if (pin := params.get("pin")) and not any(row.pk == pin for row in items[:limit]):
        pinned = rows.select_related("incident").filter(pk=pin).first()
    return {
        **base(ws, role, actor),
        "pinned": summary(pinned) if pinned else None,
        "folders": folders,
        "counts": counts,
        "total": counts[status],
        "branches": list(
            ws.enquiry_set.order_by("branch").values_list("branch", flat=True).distinct()[:500]
        ),
        "rows": [summary(row) for row in items[:limit]],
        "next": items[limit - 1].pk if len(items) > limit else None,
    }


def workspace_data(ws, role, actor):
    rows = rows_with_outcome(ws)
    counts = totals(rows)
    live = not ws.sandbox and not ws.snapshot_at
    reads = Observation.objects.filter(enquiry__workspace=ws)
    last = reads.order_by("-captured_at", "-pk").first()
    success = reads.filter(fresh=True, complete=True).order_by("-captured_at").first()
    branches = {}
    for item in rows.values("branch", "outcome").annotate(n=Count("pk")).order_by("branch"):
        branch = branches.setdefault(
            item["branch"], {"name": item["branch"], "total": 0, **dict.fromkeys(OUTCOMES, 0)}
        )
        branch[item["outcome"]] = item["n"]
        branch["total"] += item["n"]
    due = rows.filter(next_check__lte=timezone.now()).aggregate(
        size=Count("pk"), oldest=Min("next_check")
    )
    deliveries = ws.delivery_set.aggregate(size=Count("pk"), last=Max("received_at"))
    reports = Report.objects.filter(observation__enquiry__workspace=ws)
    return {
        **base(ws, role, actor),
        "counts": counts,
        "review": counts["review"],
        "enquiries": counts["all"],
        "branches": list(branches.values()),
        "due": due,
        "deliveries": deliveries,
        "source": ws.source if live else None,
        "intakeConfigured": bool(live and settings.RELAY_SOURCE_KEYS.get(ws.source)),
        "conflicts": ws.conflict_set.count(),
        "lastCheck": last.captured_at if last else None,
        "lastSuccess": success.captured_at if success else None,
        "lastIssue": last.issue if last else None,
        "readMs": last.duration_ms if last else None,
        "checks": reads.count(),
        "reports": reports.count(),
        "recoveries": Plan.objects.filter(
            observation__enquiry__workspace=ws, state="verified"
        ).count(),
        "warnings": rows.filter(outcome="verified", transport__in=["timeout", "error"]).count(),
        "firstSubmission": rows.aggregate(first=Min("submitted_at"))["first"],
        "lastSubmission": rows.aggregate(last=Max("submitted_at"))["last"],
    }
