"""Turn stored Fielddesk checks into portable, synthetic regression cases."""

from django.db.models import Max, OuterRef, Subquery
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.ingestion.models import Delivery
from apps.verification.models import Observation
from apps.verification.rules import DEADLINE
from apps.verification.suites import Pack, validate

from .handoffs import KIND, enabled


def snapshot(ws):
    if not enabled(ws):
        raise PermissionDenied()
    # Pick one recorded observation per enquiry. Do not read the client or
    # compute fresh expected labels using the verifier under test.
    latest = (
        ws.enquiry_set.filter(run=KIND, branch__in=("support", "invoice"))
        .annotate(read_id=Max("observations__pk"))
        .values("read_id")
    )
    attempt = Delivery.objects.filter(enquiry_id=OuterRef("enquiry_id"), workspace=ws).order_by(
        "-pk"
    )
    reads = (
        Observation.objects.filter(pk__in=latest, adapter="Fielddesk")
        .select_related("enquiry")
        .annotate(attempt=Subquery(attempt.values("attempt")[:1]))
        .order_by("-pk")[:30]
    )
    cases = [scenario(i, obs) for i, obs in enumerate(reads, 1)]
    if not cases:
        raise ValidationError({"detail": "Sync a request in Fielddesk before capturing returns."})
    return validate(Pack(data={"schema_version": 1, "deadline_seconds": DEADLINE, "cases": cases}))


def scenario(i, obs):
    row = obs.enquiry
    alias = f"R-{i:02}"
    age = int((obs.captured_at - row.submitted_at).total_seconds())
    # Keep the deadline comparison, without exporting real durations or keys.
    return {
        "case_id": f"{row.branch}-return-{i:02}",
        "enquiry_id": alias,
        "branch": row.branch,
        "age_seconds": DEADLINE if age >= DEADLINE else DEADLINE - 1,
        "attempt": obs.attempt or "submitted",
        "complete": obs.complete,
        "fresh": obs.fresh,
        "expected": obs.status,
        "jobs": [
            {
                "job_id": f"J-{i:02}-{idx}",
                "enquiry_id": alias,
                "branch": row.branch if job["branch"] == row.branch else "other",
                "owner": "reviewer" if (job["owner"] or "").strip() else None,
            }
            for idx, job in enumerate(obs.jobs, 1)
            if job["enquiry_id"] == row.external_id
        ],
    }
