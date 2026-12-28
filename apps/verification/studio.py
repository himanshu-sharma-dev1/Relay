"""Workspace-local scenario sets and idempotent sandbox materialisation."""

import json
from datetime import timedelta
from hashlib import sha256
from uuid import UUID

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.ingestion.models import Delivery, Enquiry
from apps.operations.models import WorkspaceEvent
from apps.workspaces.models import Workspace

from .errors import Stale
from .models import RegressionSuite, SandboxSnapshot
from .services import inspect_snapshot
from .suites import Pack, validate


def suite_id(data):
    ident = data.get("id")
    if type(ident) is not int or not 0 < ident < 2**63:
        raise ValidationError({"detail": "Choose a saved suite."})
    return ident


def describe(suite):
    return {
        "id": suite.pk,
        "name": suite.name,
        "author": suite.author,
        "updated_at": suite.updated_at,
        "version": suite.version,
    }


@transaction.atomic
def store_suite(ws, actor, data):
    name = data.get("name")
    if not isinstance(name, str) or not 0 < len(name.strip()) <= 72 or not name.isprintable():
        raise ValidationError({"detail": "Give the suite a name up to 72 characters."})
    pack = validate(Pack(data=data.get("pack")))
    Workspace.objects.select_for_update().get(pk=ws.pk)
    if "id" in data:
        if type(data.get("version")) is not int:
            raise Stale()
        suite = (
            ws.suites.select_for_update().filter(pk=suite_id(data), version=data["version"]).first()
        )
        if not suite:
            raise Stale()
        suite.version += 1
    else:
        if ws.suites.count() >= 50:
            raise ValidationError(
                {"detail": "This workspace already has 50 suites. Update an existing suite."}
            )
        suite = RegressionSuite(workspace=ws, author=actor)
    if ws.suites.filter(name__iexact=name.strip()).exclude(pk=suite.pk).exists():
        raise ValidationError({"detail": "Choose a unique suite name or load the existing suite."})
    suite.name = name.strip()
    suite.pack = pack
    suite.save()
    WorkspaceEvent.objects.create(
        workspace=ws,
        actor=actor,
        action=f"Saved suite {suite.name} · v{suite.version} · {len(pack['cases'])} scenarios",
    )
    return describe(suite)


@transaction.atomic
def create_case(ws, actor, case, token):
    if not settings.DEMO or not ws.sandbox:
        raise PermissionDenied()
    try:
        key = "STU-" + UUID(str(token)).hex
    except ValueError:
        raise ValidationError({"detail": "Use a valid run identifier."}) from None
    fingerprint = sha256(json.dumps(case, sort_keys=True).encode()).hexdigest()
    Workspace.objects.select_for_update().get(pk=ws.pk)
    prior = ws.delivery_set.filter(event_id=key).first()
    if prior:
        if prior.digest != fingerprint:
            raise Stale()
        return {"id": prior.enquiry_id, "key": key}
    row = Enquiry.objects.create(
        workspace=ws,
        external_id=key,
        branch=case["branch"],
        submitted_at=timezone.now() - timedelta(seconds=case["age_seconds"]),
        run="studio",
        scenario=case["case_id"],
    )
    Delivery.objects.create(
        workspace=ws, enquiry=row, event_id=key, digest=fingerprint, attempt=case["attempt"]
    )
    jobs = [
        {**j, "enquiry_id": key if j["enquiry_id"] == case["enquiry_id"] else "OTHER"}
        for j in case["jobs"]
    ]
    SandboxSnapshot.objects.create(
        enquiry=row,
        jobs=jobs,
        age_seconds=case["age_seconds"],
        fresh=case["fresh"],
        complete=case["complete"],
        missing_key=not case["enquiry_id"],
    )
    observation = inspect_snapshot(row)
    WorkspaceEvent.objects.create(
        workspace=ws, actor=actor, action=f"Ran {case['case_id']} · {observation.status} · {key}"
    )
    return {"id": row.pk, "key": key}
