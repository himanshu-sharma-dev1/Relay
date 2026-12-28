"""Read-only dispatch tools. Return only the evidence required for the UI."""

from django.db.models import Count, Q
from django.utils import timezone

from apps.console.selectors import REVIEW, totals
from apps.investigations.services import choices_for
from apps.verification.selectors import rows_with_outcome


def case_link(row):
    return {
        "kind": "case",
        "id": row.pk,
        "key": row.external_id,
        "detail": row.outcome,
        "revision": row.version,
    }


def result(title, text, count, links=(), metrics=(), signals=None):
    return {
        "title": title,
        "text": text,
        "count": count,
        "links": list(links),
        "metrics": [{"label": k, "value": v} for k, v in metrics],
        "signals": signals or {},
    }


def matches(rows, title, unit, reason):
    count = rows.count()
    return result(title, f"{count} {unit}. {reason}", count, [case_link(r) for r in rows[:6]])


def read_case(ctx):
    """Read the current case, independent expectation and verification verdict."""
    r = ctx.case
    if not r:
        return result(
            "Case evidence",
            "No matching case in this workspace. Select a case or enter its enquiry reference.",
            0,
        )
    return result(
        "Case evidence",
        f"{r.external_id} requested one assigned job in {r.branch}. {r.verdict}",
        1,
        [case_link(r)],
        [("Outcome", r.outcome), ("Attempt", r.transport or "Unreported"), ("Revision", r.version)],
        {"outcome": r.outcome, "hasAttempt": bool(r.transport)},
    )


def read_attempts(ctx):
    """Count workflow attempts and compare them to the latest verification."""
    r = ctx.case
    if not r:
        return result("Automation history", "No case is selected.", 0)
    deliveries = r.deliveries.order_by("-pk")
    count = deliveries.count()
    claims = deliveries.filter(attempt="success").count()
    return result(
        "Automation history",
        f"{count} recorded attempts, including {claims} success reports. The destination outcome is {r.outcome}.",
        count,
        [case_link(r)],
        [("Reported success", claims), ("Total attempts", count)],
    )


def read_revisions(ctx):
    """List recent destination read revisions, newest first."""
    r = ctx.case
    if not r:
        return result("Read history", "No case is selected.", 0)
    reads = r.observations.order_by("-revision")
    return result(
        "Read history",
        " · ".join(f"r{o.revision} {o.status}" for o in reads[:6])
        or "No destination observation yet.",
        reads.count(),
        [case_link(r)],
    )


def retry_guard(ctx):
    """Determine whether a retry risks a duplicate, without sending any request."""
    r = ctx.case
    if not r:
        return result(
            "Retry guard", "No case is selected. Do not retry without an exact reference.", 0
        )
    obs = r.observations.filter(revision=r.version).first()
    suggestion = (
        next(iter(choices_for(r, obs, r.transport).values()))
        if obs
        else "Wait for a complete destination check."
    )
    return result("Retry guard", "Hold the retry. " + suggestion, 1, [case_link(r)])


def find_silent_failures(ctx):
    """Find workflow successes followed by a verified discrepancy."""
    rows = (
        rows_with_outcome(ctx.workspace)
        .filter(transport="success", outcome__in=REVIEW)
        .order_by("-checked")
    )
    return matches(
        rows,
        "Silent failures",
        "workflow successes have a confirmed discrepancy",
        "Unknown and pending reads are excluded.",
    )


def shift_totals(ctx):
    """Summarize verification outcomes for this workspace."""
    counts = totals(rows_with_outcome(ctx.workspace))
    return result(
        "Workspace outcomes",
        f"{counts['verified']} of {counts['all']} handoffs are verified. {counts['review']} need review and {counts['unknown']} have uncertain evidence.",
        counts["all"],
        metrics=[
            ("Verified", counts["verified"]),
            ("Review", counts["review"]),
            ("Pending", counts["pending"]),
            ("Unknown", counts["unknown"]),
        ],
        signals={
            "review": counts["review"],
            "unknown": counts["unknown"],
            "pending": counts["pending"],
        },
    )


def compare_branches(ctx):
    """Rank branches by confirmed discrepancy count with sample sizes."""
    stats = (
        rows_with_outcome(ctx.workspace)
        .order_by()
        .values("branch")
        .annotate(n=Count("pk"), alerts=Count("pk", filter=Q(outcome__in=REVIEW)))
        .order_by("-alerts", "branch")
    )
    rows = list(stats[:6])
    summary = (
        f"{rows[0]['branch']} has the most confirmed discrepancies, with {rows[0]['alerts']} of {rows[0]['n']} handoffs."
        if rows and rows[0]["alerts"]
        else "No confirmed discrepancies in this workspace."
    )
    return result(
        "Branch comparison",
        summary,
        stats.count(),
        [
            {"kind": "branch", "key": i["branch"], "detail": f"{i['alerts']} of {i['n']} to review"}
            for i in rows
        ],
    )


def read_deadlines(ctx):
    """Find open incidents beyond first response time."""
    rows = (
        rows_with_outcome(ctx.workspace)
        .filter(
            incident__status="open",
            incident__acknowledged_at__isnull=True,
            incident__due_at__lte=timezone.now(),
        )
        .order_by("incident__due_at")
    )
    if ctx.mine:
        rows = rows.filter(incident__owner=ctx.actor)
    return matches(
        rows,
        "Response deadlines",
        "open incidents overdue for acknowledgement",
        "The oldest deadlines are shown first.",
    )


def read_incidents(ctx):
    """Count open cases, highest priority and unassigned incidents."""
    rows = (
        rows_with_outcome(ctx.workspace)
        .filter(incident__status="open")
        .order_by("incident__due_at")
    )
    if ctx.mine:
        rows = rows.filter(incident__owner=ctx.actor)
    stats = rows.aggregate(
        total=Count("pk"),
        urgent=Count("pk", filter=Q(incident__priority="critical")),
        free=Count("pk", filter=Q(incident__owner="")),
    )
    return result(
        "My incidents" if ctx.mine else "Incident board",
        f"{stats['total']} open incidents. {stats['urgent']} are critical and {stats['free']} are unassigned.",
        stats["total"],
        [case_link(r) for r in rows[:6]],
        [("Critical", stats["urgent"]), ("Unassigned", stats["free"])],
        stats,
    )


def check_quality(ctx):
    """Identify unknown outcomes where a complete fresh read is missing."""
    rows = rows_with_outcome(ctx.workspace).filter(outcome="unknown").order_by("-checked")
    return matches(
        rows,
        "Evidence quality",
        "unknown outcomes",
        "These records cannot prove that a destination job is missing.",
    )
