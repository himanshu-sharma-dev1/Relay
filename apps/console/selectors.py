"""Projections used by the inbox, workspace overview and connection inspector."""

import os
from datetime import timedelta

from django.conf import settings
from django.db.models import Count, Max, Min, OuterRef, Q, Subquery, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import serializers

from apps.connectors.crm import adapter_name
from apps.ingestion.models import Delivery
from apps.investigations.models import Report
from apps.recovery.models import Plan
from apps.verification.models import Observation

from .imports import enabled

OUTCOMES = ("mismatch", "missing", "duplicate", "unknown", "pending", "verified")
REVIEW = OUTCOMES[:3]


class InboxQuery(serializers.Serializer):
    status = serializers.ChoiceField(choices=(*OUTCOMES, "all", "review", "mine"), default="all")
    period = serializers.ChoiceField(choices=("all", "24h", "7d", "30d"), default="all")
    branch = serializers.CharField(max_length=80, allow_blank=True, default="")
    q = serializers.CharField(max_length=120, allow_blank=True, default="")
    before = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False)
    limit = serializers.IntegerField(min_value=1, max_value=100, default=50)


def base(ws, role, actor):
    return {
        "workspace": ws.name,
        "role": role,
        "actor": actor,
        "snapshotAt": ws.snapshot_at,
        "intelligence": "Hosted AI" if ws.sandbox and os.getenv("RELAY_AI_KEY") else "Rules only",
        "connection": "CSV snapshot"
        if ws.snapshot_at
        else "Simulator"
        if ws.sandbox
        else adapter_name(ws.source),
        "importEnabled": enabled(),
        "labEnabled": role == "demo" and settings.RELAY_N8N_LAB,
        "checkedAt": timezone.now(),
    }


def rows_with_outcome(ws):
    last = Observation.objects.filter(enquiry_id=OuterRef("pk")).order_by("-revision")
    return ws.enquiry_set.annotate(
        outcome=Coalesce(Subquery(last.values("status")[:1]), Value("pending")),
        verdict=Coalesce(Subquery(last.values("reason")[:1]), Value("Waiting for first check.")),
        version=Coalesce(Subquery(last.values("revision")[:1]), Value(0)),
        checked=Subquery(last.values("captured_at")[:1]),
        transport=Subquery(
            Delivery.objects.filter(enquiry_id=OuterRef("pk")).order_by("-pk").values("attempt")[:1]
        ),
    )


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
    return {
        **base(ws, role, actor),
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
