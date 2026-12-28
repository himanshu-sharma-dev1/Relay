"""Rules only triage the local exception. They never change a destination."""

from datetime import timedelta

from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from apps.incidents.models import Activity, Incident
from apps.verification.errors import Stale
from apps.verification.selectors import rows_with_outcome
from apps.workspaces.models import Membership, Workspace

from .models import RoutingRule, WorkspaceEvent

PRIORITIES = ("critical", "high", "normal", "low")
EXCEPTIONS = ("missing", "duplicate", "mismatch", "unknown")


def operators(ws):
    if ws.sandbox and not ws.training:
        return ["Demo operator", "Demo reviewer"]
    return list(
        Membership.objects.filter(workspace=ws, active=True, user__is_active=True)
        .exclude(role="viewer")
        .order_by("user__username")
        .values_list("user__username", flat=True)
    )


def available_rules(ws):
    return list(
        ws.rules.values(
            "id",
            "name",
            "outcome",
            "branch",
            "priority",
            "owner",
            "minutes",
            "tag",
            "enabled",
            "version",
        )
    )


class RuleForm(serializers.Serializer):
    name = serializers.CharField(max_length=70)
    outcome = serializers.ChoiceField(choices=(*EXCEPTIONS, "any"))
    branch = serializers.CharField(max_length=80, allow_blank=True, default="")
    owner = serializers.CharField(max_length=150, allow_blank=True, default="")
    priority = serializers.ChoiceField(choices=PRIORITIES)
    tag = serializers.CharField(max_length=32, allow_blank=True, default="")
    minutes = serializers.IntegerField(min_value=1, max_value=10080)


def validated(form):
    if not form.is_valid():
        field = next(iter(form.errors))
        raise ValidationError(
            {"detail": f"{field.replace('_', ' ').title()} · {form.errors[field][0]}"}
        )
    return form.validated_data


def route(case, rule):
    case.priority = rule.priority
    case.tag = rule.tag
    case.due_at = case.opened_at + timedelta(minutes=rule.minutes)
    case.rule_id = rule.id
    if rule.owner:
        case.owner = rule.owner


def transition(row, obs, now):
    case = Incident.objects.filter(enquiry=row).first()
    if obs.status not in EXCEPTIONS:
        if case and case.status == "open" and obs.status == "verified":
            case.status = "closed"
            case.version += 1
            case.save()
        return
    if case and case.status == "open":
        return
    if case is None:
        case = Incident(enquiry=row)
    else:
        case.version += 1
    case.status = "open"
    case.phase = "open"
    case.priority = "normal"
    case.snoozed_until = case.acknowledged_at = case.rule_id = None
    case.owner = case.tag = ""
    case.opened_at = now
    case.due_at = now + timedelta(hours=1)
    rules = RoutingRule.objects.filter(
        workspace_id=row.workspace_id,
        enabled=True,
        outcome__in=["any", obs.status],
        branch__in=["", row.branch],
    )
    for rule in rules:
        if rule.owner and rule.owner not in operators(row.workspace):
            continue
        route(case, rule)
        Activity.objects.create(
            enquiry=row,
            actor="Routing",
            action=f"Matched {rule.name} · {rule.priority} · {rule.minutes} min",
        )
        break
    case.save()


def matches(ws, rule):
    # Reviewed or already routed cases retain their current owner and deadline.
    rows = rows_with_outcome(ws).filter(
        incident__status="open",
        incident__phase="open",
        incident__rule_id=None,
        incident__owner="",
        incident__version=1,
    )
    if rule.outcome != "any":
        rows = rows.filter(outcome=rule.outcome)
    if rule.branch:
        rows = rows.filter(branch=rule.branch)
    return rows.order_by("pk")


@transaction.atomic
def rules(ws, actor, data):
    Workspace.objects.select_for_update().get(pk=ws.pk)
    operation = data.get("operation")
    if operation in ("publish", "preview"):
        values = validated(RuleForm(data=data))
        if values["owner"] and values["owner"] not in operators(ws):
            raise ValidationError({"detail": "Choose an active operator in this workspace."})
        rule = RoutingRule(workspace=ws, **values)
        if operation == "preview":
            rows = matches(ws, rule)
            return {
                "count": rows.count(),
                "examples": list(rows.values_list("external_id", flat=True)[:5]),
            }
        if ws.rules.count() >= 50 or ws.rules.filter(name__iexact=rule.name).exists():
            raise ValidationError({"detail": "Choose a unique name. Up to 50 rules are supported."})
        rule.save()
        change = "Published"
    else:
        if type(data.get("id")) is not int or type(data.get("version")) is not int:
            raise Stale()
        rule = ws.rules.select_for_update().filter(pk=data["id"], version=data["version"]).first()
        if not rule:
            raise Stale()
        if operation == "apply":
            if not rule.enabled or (rule.owner and rule.owner not in operators(ws)):
                raise Stale()
            rows = list(matches(ws, rule).select_for_update(of=("self",))[:100])
            changed = 0
            for row in rows:
                case = Incident.objects.select_for_update().get(enquiry=row)
                if (
                    case.version != 1
                    or case.owner
                    or case.rule_id
                    or case.phase != "open"
                    or case.status != "open"
                ):
                    continue
                route(case, rule)
                case.version += 1
                case.save()
                Activity.objects.create(
                    enquiry=row, actor=actor, action=f"Applied rule {rule.name} · {rule.priority}"
                )
                changed += 1
            WorkspaceEvent.objects.create(
                workspace=ws, actor=actor, action=f"Applied {rule.name} · {changed} incidents"
            )
            return {"changed": changed}
        if operation not in ("pause", "enable"):
            raise ValidationError({"detail": "Choose a supported routing operation."})
        rule.enabled = operation == "enable"
        rule.version += 1
        rule.save()
        change = "Enabled" if rule.enabled else "Paused"
    WorkspaceEvent.objects.create(
        workspace=ws, actor=actor, action=f"{change} rule {rule.name} · v{rule.version}"
    )
    return {"id": rule.pk, "version": rule.version}
