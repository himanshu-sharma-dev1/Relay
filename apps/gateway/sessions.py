"""Follow a registered app session without a new store, an inferred join or an external read."""

from django.db.models import F, OuterRef, Q, Subquery
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.projects.access import owner
from apps.projects.metering import usage
from apps.projects.sources import check

from .activity import visible_invocations
from .live import number
from .models import ExternalTrace, ReturnRead

LIMIT = 100


def application_traces(ws, requests):
    return (
        ExternalTrace.objects.filter(grant__workspace=ws, grant__application__workspace=ws)
        .exclude(session_id="")
        .filter(
            Q(invocation=None)
            | Q(
                invocation__in=requests,
                invocation__grant__application=F("grant__application"),
                invocation__session_id=F("session_id"),
                invocation__correlation_id=F("correlation_id"),
            )
        )
    )


def request_summary(job):
    revision = job.grant.revision
    delivery = getattr(job, "delivery", None)
    run = job.run
    report = run.report if run else {}
    return {
        "id": job.pk,
        "created": job.created,
        "agent": revision.agent.name,
        "version": revision.version,
        "run": job.run_id,
        "passed": report.get("passed"),
        "ms": report.get("ms"),
        "score": (report.get("judge") or {}).get("score"),
        "checks_failed": sum(not ok for ok in report.get("checks", {}).values()),
        "usage": usage(report),
        "reads": job.reads,
        "replays": job.replays,
        "read_at": job.read_at,
        "destination": {
            "id": delivery.pk,
            "version": delivery.source_version,
            "state": delivery.effective_state,
            "decided": delivery.decided,
        }
        if delivery
        else None,
        "observation": {"state": job.proof, "created": job.proof_at} if job.proof_at else None,
    }


def trace_summary(row):
    spans = row.payload["spans"]
    return {
        "id": row.pk,
        "invocation": row.invocation_id,
        "created": row.created,
        "name": row.payload["name"],
        "ms": row.payload["ms"],
        "failed": row.payload["failed"],
        "incomplete": row.payload.get("incomplete", False),
        "spans": len(spans),
        "tools": sum(s["kind"] == "tool" for s in spans),
        "models": sum(s["kind"] == "model" for s in spans),
        "retries": sum(s.get("attempt", 1) > 1 for s in spans),
    }


def window(rows, key):
    # Keep a directly linked record visible when a long session has rolled past it.
    newest = list(rows.order_by("-id")[:LIMIT])
    if key and not any(row.id == key for row in newest):
        newest[-1:] = [get_object_or_404(rows, pk=key)]
    return reversed(newest)


@api_view(["GET"])
@permission_classes([AllowAny])
def app_session(request):
    ws, actor = owner(request)
    params = request.query_params
    check(set(params) in ({"trace"}, {"request"}), "Choose one app trace or request.")
    kind = next(iter(params))
    check(len(params.getlist(kind)) == 1, "Choose one record.")
    key = number(params[kind])
    requests = (
        visible_invocations(ws, actor)
        .prefetch_related(None)
        .filter(grant__application__workspace=ws)
        .exclude(session_id="")
    )
    traces = application_traces(ws, requests)
    anchor = get_object_or_404(
        (traces if kind == "trace" else requests)
        .select_related(None)
        .select_related("grant__application"),
        pk=key,
    )
    app = anchor.grant.application
    scope = {"session_id": anchor.session_id, "grant__application": app}
    last = ReturnRead.objects.filter(delivery_id=OuterRef("delivery__pk")).order_by("-pk")
    requests = requests.filter(**scope).annotate(
        proof=Subquery(last.values("state")[:1]), proof_at=Subquery(last.values("created")[:1])
    )
    traces = traces.filter(**scope)
    return Response(
        {
            "application": {"id": app.id, "name": app.name, "environment": app.environment},
            "session_id": anchor.session_id,
            "total": {"requests": requests.count(), "traces": traces.count()},
            "requests": [
                request_summary(r) for r in window(requests, key if kind == "request" else None)
            ],
            "traces": [trace_summary(t) for t in window(traces, key if kind == "trace" else None)],
        }
    )
