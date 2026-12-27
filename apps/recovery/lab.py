"""Only the disposable lab supports external owner assignment. Never retry a write."""

import httpx
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.connectors import lab
from apps.incidents.models import Activity
from apps.ingestion.models import Enquiry
from apps.verification.services import record

from .models import Plan
from .services import Stale, eligible


def audit(row, plan, action):
    Activity.objects.create(
        enquiry=row, actor=plan.reviewed_by, action=f"Plan {plan.pk} · {action}"
    )


def reconcile(row, revision):
    data = lab.read(row)
    with transaction.atomic():
        locked = Enquiry.objects.select_for_update().get(pk=row.pk)
        current = locked.observations.last()
        if (current.revision if current else 0) != revision:
            raise Stale()
        obs = record(locked, **data)
        plan = (
            Plan.objects.select_for_update()
            .filter(observation__enquiry=row, state__in=["dispatching", "review"])
            .order_by("-pk")
            .first()
        )
        if plan:
            verified = (
                obs.status == "verified"
                and len(obs.jobs) == 1
                and obs.jobs[0]["job_id"] == plan.target
                and obs.jobs[0]["owner"] == plan.new_owner
            )
            plan.state = "verified" if verified else "review"
            plan.save(update_fields=["state"])
            audit(
                row,
                plan,
                "verified by read-back" if verified else "outcome uncertain, no automatic retry",
            )
    return obs


@transaction.atomic
def claim(row, plan_id, actor, reason, approve, before):
    locked = Enquiry.objects.select_for_update().get(pk=row.pk)
    plan = Plan.objects.select_for_update().filter(observation__enquiry=row, pk=plan_id).first()
    if not plan or plan.proposed_by == actor:
        raise PermissionDenied()
    if plan.state != "proposed":
        raise Stale()
    obs = locked.observations.last()
    if approve and (
        not eligible(locked, obs)
        or plan.observation_id != obs.pk
        or plan.expires_at <= timezone.now()
        or not before["complete"]
        or not before["fresh"]
        or before["jobs"] != obs.jobs
    ):
        raise Stale()
    plan.reviewed_by = actor
    plan.reason = reason
    plan.state = "dispatching" if approve else "cancelled"
    plan.save()
    audit(row, plan, f"{plan.state} · {reason}")
    return plan


def review(row, plan_id, actor, reason, approve):
    lab.require_lab(row.workspace)
    before = lab.read(row) if approve else None
    plan = claim(row, plan_id, actor, reason, approve, before)
    if not approve:
        return
    try:
        lab.assign(row, plan)
    except httpx.HTTPError:
        audit(row, plan, "dispatch unconfirmed, checking destination")
    reconcile(row, plan.observation.revision)
