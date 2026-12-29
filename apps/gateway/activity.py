"""Show the owner which client requested a run and later fetched its receipt."""

from django.db.models import Count, F, Q

from apps.projects.access import history_for

from .models import Invocation


def active_permissions(ws):
    # An unrevoked invocation grant can still be offline after unpublishing.
    return ws.grants.filter(revoked__isnull=True).aggregate(
        invoke=Count("pk", filter=Q(kind="invoke", revision__agent__published=F("revision"))),
        ingest=Count("pk", filter=Q(kind="ingest")),
    )


def summarize(job):
    run = job.run
    revision = job.grant.revision
    return {
        "id": job.id,
        "client": job.grant.name,
        "delivery": job.delivery.id if hasattr(job, "delivery") else None,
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
        .select_related("grant__revision__agent", "run", "delivery")
        .prefetch_related("reported_traces")
        .order_by("-id")
    )


def activity(ws, actor, grant=None):
    jobs = visible_invocations(ws, actor)
    if grant:
        jobs = jobs.filter(grant=grant)
    return [summarize(job) for job in jobs[:100]]
