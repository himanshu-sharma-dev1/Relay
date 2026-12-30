"""A bounded snapshot plus a change cursor for local app traces."""

from datetime import timedelta

from django.db.models import Max, Q
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.projects.access import owner
from apps.projects.sources import check

from .activity import visible_invocations
from .applications import portfolio
from .data_checks import link_latest
from .models import ExternalTrace, TraceChange
from .telemetry import present


def number(raw):
    check(
        raw.isascii() and raw.isdecimal() and len(raw) <= 19 and int(raw) < 2**63,
        "Choose a numeric ID or cursor.",
    )
    return int(raw)


def filtered(rows, params):
    if params.get("application"):
        app = number(params["application"])
        rows = rows.filter(grant__application_id=app or None)
    for name, lookup in (
        ("environment", "grant__application__environment"),
        ("session", "session_id"),
        ("correlation", "correlation_id"),
        ("task", "invocation__grant__revision__agent__project"),
        ("agent", "invocation__grant__revision__agent__name__icontains"),
    ):
        if params.get(name):
            rows = rows.filter(**{lookup: params[name]})
    if params.get("version"):
        rows = rows.filter(invocation__grant__revision__version=number(params["version"]))
    if params.get("focus"):
        rows = rows.filter(pk=number(params["focus"]))
    status = params.get("status")
    if status == "failed":
        rows = rows.filter(payload__failed=True)
    elif status == "partial":
        rows = rows.filter(payload__incomplete=True)
    elif status == "complete":
        rows = rows.filter(payload__failed=False).filter(
            Q(payload__incomplete=False) | Q(payload__incomplete__isnull=True)
        )
    else:
        check(not status, "Choose a trace status.")
    hours = number(params.get("hours") or "0")
    check(hours <= 8760, "Choose a window of one year or less.")
    if hours:
        rows = rows.filter(created__gte=timezone.now() - timedelta(hours=hours))
    return rows


def matches(payload, params):
    spans = payload["spans"]
    model = params.get("model", "").casefold()
    if model and not any(model in s.get("model", "").casefold() for s in spans):
        return False
    issue = params.get("issue")
    if issue == "tool":
        return any(s["kind"] == "tool" and s["failed"] for s in spans)
    if issue == "retry":
        return any(s.get("attempt", 1) > 1 for s in spans)
    if issue == "check":
        return any(s["kind"] == "check" and s["failed"] for s in spans)
    if issue == "transport":
        return any(
            s.get("error") == "transport" or s["kind"] == "http" and s["failed"] for s in spans
        )
    if issue == "tokens":
        return sum((s.get("input") or 0) + (s.get("output") or 0) for s in spans) >= number(
            params.get("minimum") or "1000"
        )
    if issue == "cost":
        return sum(s.get("usd") or 0 for s in spans) * 1_000_000 >= number(
            params.get("minimum") or "1000"
        )
    return True


@api_view(["GET"])
@permission_classes([AllowAny])
def live_traces(request):
    ws, actor = owner(request)
    params = request.query_params
    check(
        params.get("issue", "") in ("", "tool", "retry", "check", "transport", "tokens", "cost"),
        "Choose a supported signal.",
    )
    jobs = visible_invocations(ws, actor)
    events = TraceChange.objects.filter(trace__grant__workspace=ws)
    cursor = events.aggregate(last=Max("pk"))["last"] or 0
    after = number(params.get("after", "0"))
    rows = ExternalTrace.objects.filter(grant__workspace=ws).filter(
        Q(invocation=None) | Q(invocation__in=jobs)
    )
    rows = filtered(rows, params)
    latest = (
        rows.select_related("grant", "invocation__grant__revision__agent")
        .annotate(last=Max("changes__id"))
        .order_by("-last", "-id")
    )
    changes = 0
    items = []
    total = 0
    changed = after != cursor
    if changed or "after" not in params or params.get("hours"):
        # SQLite and Postgres share the same per-span predicate. Apply it before the display limit.
        for row in latest.iterator(chunk_size=100):
            if not matches(row.payload, params):
                continue
            total += 1
            changes += int((row.last or 0) > after)
            if len(items) < 100:
                revision = row.invocation.grant.revision if row.invocation else None
                items.append(
                    {
                        **present(row),
                        "version": revision.version if revision else None,
                        "agent": revision.agent.name if revision else None,
                    }
                )
    pending = jobs.filter(run=None)
    if params.get("application"):
        pending = pending.filter(grant__application_id=number(params["application"]) or None)
    if params.get("environment"):
        pending = pending.filter(grant__application__environment=params["environment"])
    result = {
        "cursor": cursor,
        "changes": changes,
        "waiting": [
            {"id": x.id, "client": x.grant.name, "request_id": x.request_id, "created": x.created}
            for x in pending[:10]
        ],
    }
    if changed or "after" not in params or params.get("hours"):
        result.update(items=link_latest(ws, items), total=total, applications=portfolio(ws))
    return Response(result)
