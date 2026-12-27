"""Inject one condition into the current demo case without touching the source ledger."""

from django.conf import settings
from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.incidents.models import Activity
from apps.ingestion.models import Delivery, Enquiry

from .services import inspect_snapshot


@transaction.atomic
def simulate(row, scenario, revision):
    row = Enquiry.objects.select_for_update().get(pk=row.pk)
    if not settings.DEMO or not row.workspace.sandbox:
        raise PermissionDenied()
    if row.observations.last().revision != revision:
        raise ValidationError({"detail": "Refresh before running another scenario."})
    state = row.snapshot
    job = {
        "job_id": "J-1",
        "enquiry_id": row.external_id,
        "branch": row.branch,
        "owner": "East desk",
    }
    states = {
        "lost-response": ([job], "timeout"),
        "disconnected": ([], "error"),
        "dropped-trigger": ([], "no_trigger"),
        "wrong-branch": (
            [{**job, "branch": "west" if row.branch != "west" else "east"}],
            "success",
        ),
        "delayed": ([], "submitted"),
        "stale-read": ([], "success"),
        "unassigned": ([{**job, "owner": None}], "success"),
        "duplicate-jobs": ([job, {**job, "job_id": "J-2"}], "success"),
        "reconnected": ([job], "success"),
    }
    if not isinstance(scenario, str) or scenario not in states:
        raise ValidationError({"detail": "Select a known scenario."})
    state.jobs, attempt = states[scenario]
    state.complete = scenario != "disconnected"
    state.fresh = state.complete and scenario != "stale-read"
    state.missing_key = False
    state.age_seconds = 60 if scenario == "delayed" else 360
    state.save()
    row.scenario = scenario
    row.save(update_fields=["scenario"])
    Delivery.objects.create(
        workspace=row.workspace,
        enquiry=row,
        event_id=f"{row.pk}:{revision}",
        digest="simulation",
        attempt=attempt,
    )
    Activity.objects.create(enquiry=row, actor="Simulator", action=f"Applied {scenario}")
    return inspect_snapshot(row)
