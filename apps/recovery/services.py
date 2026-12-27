"""Only synthetic snapshots are writable. All changes are atomic local mutations."""

from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied

from apps.incidents.models import Activity
from apps.ingestion.models import Enquiry
from apps.verification.services import inspect_snapshot

from .models import Plan


class Stale(APIException):
    status_code = 409
    default_detail = "Evidence changed or approval expired. Refresh and review the latest revision."


def eligible(row, obs):
    if not settings.DEMO or not row.workspace.sandbox or not obs or obs.status != "mismatch":
        return False
    if row.run == "n8n-lab" and (
        not settings.RELAY_N8N_LAB
        or Plan.objects.filter(
            observation__enquiry=row, state__in=["dispatching", "review"]
        ).exists()
    ):
        return False
    return len(obs.jobs) == 1 and obs.jobs[0]["branch"] == row.branch and not obs.jobs[0]["owner"]


@transaction.atomic
def preview(row, revision, actor):
    row = Enquiry.objects.select_for_update().get(pk=row.pk)
    obs = row.observations.last()
    if not eligible(row, obs) or revision != obs.revision:
        raise Stale()
    pending = obs.plans.filter(state="proposed", expires_at__gt=timezone.now()).first()
    if pending:
        return pending
    plan = Plan.objects.create(
        observation=obs,
        expires_at=timezone.now() + timedelta(minutes=10),
        target=obs.jobs[0]["job_id"],
        proposed_by=actor,
        new_owner=f"{row.branch.title()} desk",
    )
    Activity.objects.create(
        enquiry=row, actor=actor, action=f"Proposed owner change · plan {plan.pk}"
    )
    return plan


@transaction.atomic
def review(row, plan_id, actor, reason, approve):
    row = Enquiry.objects.select_for_update().get(pk=row.pk)
    plan = Plan.objects.select_for_update().filter(pk=plan_id, observation__enquiry=row).first()
    if not plan or not settings.DEMO or not row.workspace.sandbox or actor == plan.proposed_by:
        raise PermissionDenied()
    if plan.state != "proposed":
        return plan
    obs = row.observations.last()
    state = row.snapshot
    if approve and (
        plan.expires_at <= timezone.now()
        or obs.pk != plan.observation_id
        or not eligible(row, obs)
        or not state.complete
        or not state.fresh
        or state.jobs != obs.jobs
    ):
        raise Stale()
    plan.reviewed_by = actor
    plan.reason = reason
    plan.state = "cancelled"
    if approve:
        state.jobs[0]["owner"] = plan.new_owner
        state.save(update_fields=["jobs"])
        row.refresh_from_db()
        result = inspect_snapshot(row)
        plan.state = "verified" if result.status == "verified" else "review"
    plan.save()
    Activity.objects.create(
        enquiry=row, actor=actor, action=f"Plan {plan.pk} {plan.state} · {reason}"
    )
    return plan
