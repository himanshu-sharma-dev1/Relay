"""Show the owner which client requested a run and later fetched its receipt."""

from django.db.models import Q

from apps.projects.access import history_for

from .models import Invocation


def summarize(job):
    run = job.run
    revision = job.grant.revision
    return {
        "id": job.id,
        "client": job.grant.name,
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


def activity(ws, actor, grant=None):
    jobs = (
        Invocation.objects.filter(grant__workspace=ws, grant__revision__agent__workspace=ws)
        .filter(Q(run__isnull=True) | Q(run__in=history_for(ws, actor)))
        .select_related("grant__revision__agent", "run")
        .order_by("-id")
    )
    if grant:
        jobs = jobs.filter(grant=grant)
    return [summarize(job) for job in jobs[:100]]
