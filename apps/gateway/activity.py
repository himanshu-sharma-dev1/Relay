"""Show the owner which client requested a run and later fetched its receipt."""

from datetime import timedelta

from django.db.models import Count, F, Prefetch, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone

from apps.projects.access import history_for
from apps.projects.metering import usage
from apps.projects.sources import check

from .models import ExternalTrace, Invocation


def active_permissions(ws):
    # An unrevoked invocation grant can still be offline after unpublishing.
    return ws.grants.filter(revoked__isnull=True).aggregate(
        invoke=Count("pk", filter=Q(kind="invoke", revision__agent__published=F("revision"))),
        ingest=Count("pk", filter=Q(kind="ingest")),
        check=Count("pk", filter=Q(kind="check")),
    )


def summarize(job):
    run = job.run
    revision = job.grant.revision
    report = run.report if run else {}
    delivery = getattr(job, "delivery", None)
    return {
        "id": job.id,
        "client": job.grant.name,
        "delivery": delivery.id if delivery else None,
        "destination": {
            "kind": job.grant.target,
            "source": delivery.source_id,
            "version": delivery.source_version,
            "state": delivery.effective_state,
            "decided": delivery.decided,
            "expires": delivery.expires,
            "updated": delivery.updated,
        }
        if delivery
        else None,
        "score": (report.get("judge") or {}).get("score"),
        "failed_checks": [name for name, passed in report.get("checks", {}).items() if not passed],
        "usage": usage(report),
        "application": job.grant.application_id,
        "correlation_id": job.correlation_id,
        "session_id": job.session_id,
        "traces": [r.pk for r in job.reported_traces.all()],
        "request_id": job.request_id,
        "agent": revision.agent.name,
        "version": revision.version,
        "run": run.pk if run else None,
        "model": run.model if run else None,
        "ms": run.report["ms"] if run else None,
        "passed": run.report["passed"] if run else None,
        "created": job.created,
        "read_at": job.read_at,
        "reads": job.reads,
        "replays": job.replays,
    }


def visible_invocations(ws, actor):
    return (
        Invocation.objects.filter(grant__workspace=ws, grant__revision__agent__workspace=ws)
        .filter(Q(run__isnull=True) | Q(run__in=history_for(ws, actor)))
        .filter(Q(grant__application__isnull=True) | Q(grant__application__workspace=ws))
        .select_related("grant__revision__agent", "run", "delivery")
        .prefetch_related(
            Prefetch(
                "reported_traces",
                queryset=ExternalTrace.objects.filter(grant__workspace=ws).only(
                    "pk", "invocation_id"
                ),
            )
        )
        .order_by("-id")
    )


def activity(ws, actor, grant, params):
    jobs = visible_invocations(ws, actor)
    if grant:
        jobs = jobs.filter(grant=grant)
    application = params.get("application")
    if application == "unassigned":
        jobs = jobs.filter(grant__application__isnull=True)
    elif application is not None:
        check(
            application.isascii()
            and application.isdigit()
            and len(application) <= 19
            and 0 < int(application) < 2**63,
            "Choose an application.",
        )
        app = get_object_or_404(ws.client_apps, pk=int(application))
        jobs = jobs.filter(grant__application=app)
    days = params.get("days")
    if days is not None:
        check(days in ("1", "7", "30"), "Choose a time window.")
        jobs = jobs.filter(created__gte=timezone.now() - timedelta(days=int(days)))
    invocation = params.get("invocation")
    if invocation is not None:
        check(
            invocation.isascii()
            and invocation.isdigit()
            and len(invocation) <= 19
            and 0 < int(invocation) < 2**63,
            "Choose a request.",
        )
        return [summarize(get_object_or_404(jobs, pk=int(invocation)))], 1
    return [summarize(job) for job in jobs[:100]], jobs.count()
