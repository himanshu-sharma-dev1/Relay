from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from apps.console.selectors import rows_with_outcome, summary
from apps.incidents.models import Activity, Incident
from apps.ingestion.models import Enquiry
from apps.verification.errors import Stale

from .routing import PRIORITIES, operators, validated


class Reference(serializers.Serializer):
    id = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    version = serializers.IntegerField(min_value=1)
    revision = serializers.IntegerField(min_value=1)


class Change(serializers.Serializer):
    items = Reference(many=True, min_length=1, max_length=100)
    operation = serializers.ChoiceField(
        choices=["assign", "acknowledge", "escalate", "snooze", "resume", "priority", "tag", "note"]
    )
    value = serializers.CharField(max_length=180, default="", allow_blank=True)


def card(row, now):
    case = row.incident
    awake = case.snoozed_until and case.snoozed_until <= now
    return {
        **summary(row),
        "version": case.version,
        "priority": case.priority,
        "tag": case.tag,
        "phase": "open" if awake else case.phase,
        "due": case.due_at,
        "snoozedUntil": None if awake else case.snoozed_until,
        "opened": case.opened_at,
        "acknowledged": case.acknowledged_at,
        "rule": case.rule_id,
        "overdue": bool(case.due_at and not case.acknowledged_at and case.due_at <= now),
    }


def board(ws):
    now = timezone.now()
    rows = (
        rows_with_outcome(ws)
        .filter(incident__status="open")
        .select_related("incident")
        .order_by("incident__due_at", "pk")
    )
    return {
        "operators": operators(ws),
        "total": rows.count(),
        "items": [card(row, now) for row in rows[:500]],
        "serverTime": now,
    }


def update(case, op, value, now):
    if op == "assign":
        case.owner = value
        return "Assigned to " + value if value else "Released incident"
    if op == "priority":
        case.priority = value
        return "Priority · " + value
    if op == "tag":
        case.tag = value
        return "Tagged " + value if value else "Removed tag"
    if op == "note":
        return "Note · " + value
    case.snoozed_until = None
    if op == "snooze":
        case.phase = "snoozed"
        case.snoozed_until = now + timedelta(minutes=int(value))
        return f"Snoozed for {value} minutes"
    if op == "resume":
        case.phase = "open"
        return "Returned to open queue"
    if op == "escalate":
        case.phase = "escalated"
        case.priority = "critical"
        return "Escalated for review"
    case.phase = "working"
    case.acknowledged_at = case.acknowledged_at or now
    return "Acknowledged incident"


@transaction.atomic
def bulk(ws, actor, data):
    values = validated(Change(data=data))
    op = values["operation"]
    value = values["value"]
    refs = {item["id"]: item for item in values["items"]}
    if (
        len(refs) != len(values["items"])
        or (op == "assign" and value and value not in operators(ws))
        or (op == "priority" and value not in PRIORITIES)
        or (op == "note" and not value)
        or (op == "tag" and len(value) > 32)
        or (op == "snooze" and value not in ("15", "60", "240", "1440"))
    ):
        raise ValidationError({"detail": "Check the selected cases, operator and action value."})
    rows = list(
        Enquiry.objects.select_for_update().filter(pk__in=refs, workspace=ws).order_by("pk")
    )
    if len(rows) != len(refs):
        raise Stale()
    now = timezone.now()
    for row in rows:
        case = (
            Incident.objects.select_for_update()
            .filter(enquiry=row, status="open", version=refs[row.pk]["version"])
            .first()
        )
        if not case or row.observations.last().revision != refs[row.pk]["revision"]:
            raise Stale()
        message = update(case, op, value, now)
        case.version += 1
        case.save()
        Activity.objects.create(enquiry=row, actor=actor, action=message)
    return {"changed": len(rows)}
