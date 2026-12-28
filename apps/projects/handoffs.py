"""Follow Fielddesk requests into the same outcome ledger as automation handoffs.

A model run is a processing attempt. Only an independent read of a matching
reviewed draft proves that the local client received it.
"""

from datetime import UTC, datetime
from time import monotonic

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.connectors.crm import unknown
from apps.connectors.registry import binding
from apps.ingestion.models import Delivery, Enquiry
from apps.operations.models import WorkspaceEvent
from apps.verification.rules import DEADLINE
from apps.verification.services import record
from apps.workspaces.models import Workspace
from apps.workspaces.personal import ACTOR

from . import sources
from .receipts import verified_read

KIND = "fielddesk"
PREFIX = "FD-"


def enabled(ws):
    return not ws.sandbox and not ws.snapshot_at and binding(ws.source).key == KIND


def enquiry_id(ws, key):
    if enabled(ws):
        return (
            ws.enquiry_set.filter(run=KIND, external_id=PREFIX + key)
            .values_list("pk", flat=True)
            .first()
        )


def linked_runs(row):
    return row.workspace.project_runs.filter(
        actor=ACTOR, project=row.branch, source=row.external_id[len(PREFIX) :], watch__isnull=True
    )


def evidence(row):
    key = row.external_id[len(PREFIX) :]
    try:
        data = sources.read(key)
        if sources.digest([data["project"], data["text"]]) != row.source_digest:
            return unknown("source_changed"), []
        state, receipt, runs = verified_read(key, data, linked_runs(row))
    except (ValidationError, OSError):
        return unknown("unavailable"), []
    if state == "conflict":
        return unknown("receipt_conflict"), runs
    jobs = []
    if receipt:
        matched = next(run for run in runs if run.pk == receipt["run"])
        jobs.append(
            {
                "job_id": f"run-{receipt['run']}",
                "enquiry_id": row.external_id,
                "branch": receipt["project"],
                "owner": matched.actor,
            }
        )
    return {"jobs": jobs, "fresh": True, "complete": True}, runs


def lookup_receipt(source, external_id):
    row = (
        Enquiry.objects.select_related("workspace")
        .filter(workspace__source=source, external_id=external_id, run=KIND)
        .first()
    )
    if not row or not enabled(row.workspace):
        return unknown("unavailable")
    return evidence(row)[0]


def route_unreturned(ws):
    # Install on first use only. Never replace or re-enable a user's own policy.
    if ws.rules.exists() or ws.enquiry_set.exists():
        return
    rule = ws.rules.create(
        name="Review overdue Fielddesk returns",
        outcome="missing",
        priority="high",
        owner=ACTOR,
        minutes=60,
        tag="return",
    )
    WorkspaceEvent.objects.create(
        workspace=ws, actor="Relay", action=f"Installed local rule · {rule.name}"
    )


@transaction.atomic
def monitor(ws, key):
    if not enabled(ws):
        return
    ws = Workspace.objects.select_for_update().get(pk=ws.pk)
    row = ws.enquiry_set.select_for_update().filter(external_id=PREFIX + key).first()
    if row and row.run != KIND:
        return
    if not row:
        try:
            data = sources.read(key)
            submitted = datetime.fromtimestamp(
                (sources.folder() / (key + ".json")).stat().st_mtime, UTC
            )
        except (ValidationError, OSError, OverflowError, ValueError):
            return
        route_unreturned(ws)
        row = ws.enquiry_set.create(
            external_id=PREFIX + key,
            branch=data["project"],
            submitted_at=min(submitted, timezone.now()),
            run=KIND,
            scenario=data["project"] + "-return",
            source_digest=sources.digest([data["project"], data["text"]]),
        )
    started = monotonic()
    read, runs = evidence(row)
    duration = int((monotonic() - started) * 1000)
    existing = set(row.deliveries.values_list("event_id", flat=True))
    attempts = [
        Delivery(
            workspace=ws,
            enquiry=row,
            event_id=f"fielddesk-run-{run.pk}",
            digest=run.signature,
            attempt="success" if run.report["passed"] else "error",
        )
        for run in reversed(runs)
        if f"fielddesk-run-{run.pk}" not in existing
    ]
    Delivery.objects.bulk_create(attempts)
    last = row.observations.last()
    overdue = (
        last
        and last.status == "pending"
        and (timezone.now() - row.submitted_at).total_seconds() >= DEADLINE
    )
    if (
        not last
        or attempts
        or overdue
        or last.issue != read.get("issue", "")
        or last.jobs != read["jobs"]
    ):
        record(row, adapter="Fielddesk", duration_ms=duration, **read)
    return row.pk


def sync(ws):
    """Reconcile the client's visible window and check for removed sources."""
    current = [i["id"] for i in reversed(sources.fielddesk_items())]
    known = (
        ws.enquiry_set.filter(run=KIND).order_by("-pk").values_list("external_id", flat=True)[:100]
    )
    keys = dict.fromkeys([*current, *(i[len(PREFIX) :] for i in known)])
    return {"checked": sum(1 for key in keys if monitor(ws, key))}
