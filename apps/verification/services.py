from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.incidents.models import Activity, Incident
from apps.ingestion.models import Enquiry

from .models import Observation
from .rules import DEADLINE, decide


@transaction.atomic
def record(
    enquiry,
    *,
    jobs,
    complete,
    fresh,
    age_seconds=None,
    missing_key=False,
    adapter="",
    issue="",
    duration_ms=None,
):
    row = Enquiry.objects.select_for_update().get(pk=enquiry.pk)
    previous = row.observations.last()
    now = timezone.now()
    age = age_seconds if age_seconds is not None else (now - row.submitted_at).total_seconds()
    result = decide(
        enquiry_id=None if missing_key else row.external_id,
        branch=row.branch,
        age_seconds=age,
        complete=complete,
        fresh=fresh,
        jobs=jobs,
    )
    obs = Observation.objects.create(
        enquiry=row,
        jobs=jobs,
        adapter=adapter,
        issue=issue,
        duration_ms=duration_ms,
        complete=complete,
        fresh=fresh,
        status=result.status,
        reason=result.reason,
        revision=previous.revision + 1 if previous else 1,
    )
    case = Incident.objects.filter(enquiry=row).first()
    if case or result.status not in ("verified", "pending"):
        Incident.objects.update_or_create(
            enquiry=row, defaults={"status": "closed" if result.status == "verified" else "open"}
        )
    if not previous or previous.status != result.status:
        Activity.objects.create(
            enquiry=row, actor="Relay", action=f"{result.status.title()} · {result.reason}"
        )
    row.next_check = None
    if not row.workspace.sandbox and not row.workspace.snapshot_at:
        if result.status == "pending":
            row.next_check = row.submitted_at + timedelta(seconds=DEADLINE)
        elif result.status != "verified":
            row.next_check = now + timedelta(minutes=min(60, 2 ** min(obs.revision, 6)))
    row.save(update_fields=["next_check"])
    return obs


def inspect_snapshot(enquiry):
    state = enquiry.snapshot
    return record(
        enquiry,
        jobs=state.jobs,
        complete=state.complete,
        fresh=state.fresh,
        age_seconds=state.age_seconds,
        missing_key=state.missing_key,
        adapter="Simulator",
        issue="missing_key"
        if state.missing_key
        else "incomplete"
        if not state.complete
        else "stale"
        if not state.fresh
        else "",
    )
