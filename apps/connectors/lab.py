"""An opt-in exercise against the loopback-only n8n workflow and CRM sandbox."""

from datetime import timedelta
from time import monotonic
from uuid import uuid4

import httpx
from django.conf import settings
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.ingestion.services import accept
from apps.verification.services import record

from .crm import read_http, unknown

WORKFLOW = "http://127.0.0.1:5679/webhook/relay-demo"
SANDBOX = "http://127.0.0.1:8766"
RUN = "n8n-lab"


def require_lab(ws):
    if not (settings.DEMO and ws.sandbox and settings.RELAY_N8N_LAB):
        raise PermissionDenied("The local n8n lab is disabled.")


def read(row):
    require_lab(row.workspace)
    if row.run != RUN:
        raise PermissionDenied()
    started = monotonic()
    try:
        with httpx.Client(timeout=3, trust_env=False, follow_redirects=False) as client:
            data = read_http(client, SANDBOX, row.external_id)
    except httpx.HTTPError:
        data = unknown("unreachable")
    except (ValueError, TypeError, KeyError, OverflowError):
        data = unknown("invalid")
    return {**data, "adapter": "n8n lab", "duration_ms": int((monotonic() - started) * 1000)}


def launch(ws, scenario):
    require_lab(ws)
    if scenario not in ("success", "unassigned", "dropped"):
        raise ValidationError({"detail": "Choose a lab scenario."})
    # Use synthetic data only. The caller cannot select a target, URL or payload.
    data = {
        "enquiry_id": "LAB-" + uuid4().hex[:16],
        "branch": "east",
        "submitted_at": timezone.now() - timedelta(seconds=360),
    }

    def log(attempt):
        event = uuid4().hex
        delivery, _ = accept(ws, {**data, "event_id": event, "attempt": attempt}, event)
        return delivery.enquiry

    row = log("submitted")
    row.run = RUN
    row.scenario = "n8n-" + scenario
    row.next_check = None
    row.save(update_fields=["run", "scenario", "next_check"])
    attempt = "no_trigger"
    if scenario != "dropped":
        payload = {
            **data,
            "submitted_at": data["submitted_at"].isoformat(),
            "owner": None if scenario == "unassigned" else "East desk",
        }
        try:
            with httpx.Client(timeout=6, trust_env=False, follow_redirects=False) as client:
                response = client.post(WORKFLOW, json=payload)
            attempt = "success" if response.is_success else "error"
        except httpx.TimeoutException:
            attempt = "timeout"
        except httpx.HTTPError:
            attempt = "error"
    log(attempt)
    result = record(row, **read(row))
    return {"id": row.id, "key": row.external_id, "status": result.status, "attempt": attempt}


def assign(row, plan):
    require_lab(row.workspace)
    if row.run != RUN or not row.external_id.startswith("LAB-"):
        raise PermissionDenied()
    with httpx.Client(timeout=4, trust_env=False, follow_redirects=False) as client:
        response = client.post(
            SANDBOX + "/assign",
            json={
                "operation": f"{row.external_id}-{plan.pk}",
                "job_id": plan.target,
                "enquiry_id": row.external_id,
                "branch": row.branch,
                "owner": plan.new_owner,
            },
        )
        response.raise_for_status()
