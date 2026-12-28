"""Walk a validated path against one enquiry. Only the reviewed apply step writes."""

import hashlib
import json
from copy import copy
from uuid import uuid4

from django.core import signing
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone

from apps.console.selectors import REVIEW
from apps.incidents.models import Incident
from apps.ingestion.models import Enquiry
from apps.investigations.services import choices_for
from apps.operations.board import bulk, update
from apps.operations.models import WorkspaceEvent
from apps.operations.routing import operators
from apps.verification.errors import Stale
from apps.workspaces.models import Workspace

from .models import Execution
from .schema import ACTIONS

SALT = "relay.playbook.preview.v1"
WINDOW = 300


def fingerprint(value):
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def context(ws, row_id, lock):
    if lock:
        get_object_or_404(Enquiry.objects.select_for_update(), workspace=ws, pk=row_id)
    row = get_object_or_404(Enquiry.objects.select_related("workspace"), workspace=ws, pk=row_id)
    obs = row.observations.last()
    delivery = row.deliveries.last()
    cases = Incident.objects.select_for_update() if lock else Incident.objects
    case = cases.filter(enquiry=row, status="open").first()
    return row, obs, delivery, case


def inspect(plan, actor, evidence, team, now=None):
    row, obs, delivery, case = evidence
    shadow = copy(case)
    now = now or timezone.now()
    state = obs.status if obs else "pending"
    attempt = delivery.attempt if delivery else "unreported"
    cursor = plan.start
    steps = []
    effects = 0
    blocked = False
    while cursor:
        node = plan.nodes[cursor]
        kind = node["kind"]
        value = node.get("value", "")
        port = "next"
        if kind == "start":
            detail = f"{row.external_id} · {row.branch} · {attempt}"
        elif kind == "evidence":
            detail = obs.reason if obs else "Waiting for the first destination check."
        elif kind == "guidance":
            detail = (
                next(iter(choices_for(row, obs, attempt).values())) if obs else "Wait for evidence."
            )
        elif kind == "condition":
            field = node["field"]
            facts = {
                "status": state,
                "attempt": attempt,
                "branch": row.branch,
                "incident": "open" if shadow else "none",
                "priority": shadow.priority if shadow else "none",
                "unassigned": "yes" if shadow and not shadow.owner else "no",
                "overdue": "yes"
                if shadow and shadow.due_at and not shadow.acknowledged_at and shadow.due_at <= now
                else "no",
                "silent": "yes" if state in REVIEW and attempt == "success" else "no",
            }
            actual = facts[field]
            port = "yes" if actual == value else "no"
            detail = f"{field.title()} · {actual} · {'matched' if port == 'yes' else 'did not match'} {value}"
        elif kind in ACTIONS:
            if kind == "assign" and value == "@me":
                value = actor
            if not shadow or not obs:
                detail = "This action requires an open incident with observed evidence."
                blocked = True
            elif kind == "assign" and value not in team:
                detail = "Choose a current member with operator permissions."
                blocked = True
            else:
                detail = update(shadow, kind, value, now)
                effects += 1
        else:
            detail = "End of path"
            port = None
        if blocked:
            port = None
        steps.append({"id": cursor, "kind": kind, "port": port, "detail": detail, "value": value})
        if blocked:
            break
        cursor = plan.links[cursor].get(port)

    return {
        "steps": steps,
        "effects": effects if not blocked else 0,
        "blocked": blocked,
        "revision": obs.revision if obs else 0,
        "version": case.version if case else 0,
        "delivery": delivery.pk if delivery else None,
    }


def identity(ws, actor, row_id, plan):
    return {
        "ws": ws.pk,
        "actor": actor,
        "case": row_id,
        "definition": fingerprint([plan.name, plan.graph]),
    }


def preview(ws, actor, row_id, plan, writable):
    result = inspect(plan, actor, context(ws, row_id, False), operators(ws))
    ticket = None
    if writable and result["effects"]:
        ticket = signing.dumps(
            {
                **identity(ws, actor, row_id, plan),
                "observation": fingerprint(result),
                "nonce": uuid4().hex,
            },
            salt=SALT,
        )
    return {**result, "ticket": ticket, "expiresIn": WINDOW}


def receipt(execution):
    return {"id": execution.pk, "effects": execution.effects, "revision": execution.revision}


@transaction.atomic
def run(ws, actor, row_id, plan, ticket):
    if not isinstance(ticket, str) or len(ticket) > 2000:
        raise Stale()
    try:
        data = signing.loads(ticket, salt=SALT, max_age=WINDOW)
    except signing.BadSignature:
        raise Stale() from None
    if not all(data.get(k) == v for k, v in identity(ws, actor, row_id, plan).items()):
        raise Stale()
    Workspace.objects.select_for_update().get(pk=ws.pk)
    repeat = Execution.objects.filter(
        request=data["nonce"], enquiry_id=row_id, enquiry__workspace=ws, actor=actor
    ).first()
    if repeat:
        return receipt(repeat)
    evidence = context(ws, row_id, True)
    result = inspect(plan, actor, evidence, operators(ws))
    if not result["effects"] or data.get("observation") != fingerprint(result):
        raise Stale()
    ref = {"id": row_id, "version": result["version"], "revision": result["revision"]}
    for step in result["steps"]:
        if step["kind"] in ACTIONS:
            bulk(ws, actor, {"items": [ref], "operation": step["kind"], "value": step["value"]})
            ref["version"] += 1
    execution = Execution.objects.create(
        enquiry_id=row_id,
        actor=actor,
        request=data["nonce"],
        name=plan.name,
        revision=result["revision"],
        effects=result["effects"],
        steps=result["steps"],
        graph=plan.graph,
    )
    WorkspaceEvent.objects.create(
        workspace=ws,
        actor=actor,
        action=(
            f"Ran flow · {plan.name} · {evidence[0].external_id} · "
            f"{result['effects']} {'change' if result['effects'] == 1 else 'changes'}"
        ),
    )
    return receipt(execution)
