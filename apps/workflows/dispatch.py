"""An approved handoff can send only a generated training identifier to the local lab."""

import re
from time import monotonic
from uuid import uuid4

import httpx
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.connectors.crm import read_http, unknown
from apps.connectors.lab import SANDBOX, WORKFLOW
from apps.ingestion.services import accept
from apps.verification.errors import Stale
from apps.verification.services import record

KIND = "workflow-lab"


def require_lab():
    if not settings.RELAY_WORKFLOW_LAB or settings.DEMO:
        raise PermissionDenied("Start the isolated examples with the workflow lab enabled.")


def check_lab():
    require_lab()
    result = {}
    for name, url in (("n8n", "http://127.0.0.1:5679/healthz"), ("crm", SANDBOX + "/health")):
        try:
            r = httpx.get(url, timeout=2, follow_redirects=False, trust_env=False)
            result[name] = r.status_code == 200 and (
                name == "n8n" or r.json().get("service") == "relay-crm-sandbox"
            )
        except (httpx.HTTPError, ValueError, AttributeError):
            result[name] = False
    return result


def target(run, scenario):
    return {
        "enquiry_id": run.correlation,
        "branch": "east",
        "owner": None if scenario == "unassigned" else "East desk",
        "scenario": scenario,
        "schema": 1,
    }


def send(payload):
    require_lab()
    if payload["scenario"] == "dropped":
        return {"transport": "no_trigger"}
    try:
        with httpx.Client(timeout=6, trust_env=False, follow_redirects=False) as client:
            r = client.post(WORKFLOW, json={k: v for k, v in payload.items() if k != "scenario"})
            ref = r.headers.get("x-n8n-execution-id", "")
            return {
                "transport": "success" if r.is_success else "error",
                "http": r.status_code,
                "execution": ref if re.fullmatch(r"[a-zA-Z0-9_-]{1,90}", ref) else "",
            }
    except httpx.TimeoutException:
        return {"transport": "timeout"}
    except httpx.HTTPError:
        return {"transport": "error"}


def read(key):
    require_lab()
    if not re.fullmatch(r"LAB-[a-f0-9]{18}", key):
        return unknown("invalid")
    try:
        with httpx.Client(timeout=3, trust_env=False, follow_redirects=False) as client:
            return read_http(client, SANDBOX, key)
    except httpx.HTTPError:
        return unknown("unreachable")
    except (ValueError, TypeError, KeyError, OverflowError, AttributeError):
        return unknown("invalid")


def checked(key):
    evidence = read(key)
    if (
        any(
            job["enquiry_id"] != key
            or job["job_id"] != "job-" + key
            or (job["owner"] and job["owner"] != "East desk")
            for job in evidence["jobs"]
        )
        and len(evidence["jobs"]) == 1
    ):
        return unknown("conflicting_record")
    return evidence


def delivery(ws, record, attempt):
    event = uuid4().hex
    row, _ = accept(ws, {**record, "attempt": attempt, "event_id": event}, event)
    if not row:
        raise Stale("The correlation ID has conflicting evidence.")
    return row.enquiry


def launch(ws, run, node):
    require_lab()
    # Before sending, bind this attempt to its one durable incident. Never retry the POST.
    payload = target(run, node["config"]["scenario"])
    with transaction.atomic():
        if run.enquiry_id or ws.enquiry_set.filter(external_id=run.correlation).exists():
            raise Stale("A dispatch already exists. Inspect the receipt.")
        record = {"enquiry_id": run.correlation, "branch": "east", "submitted_at": timezone.now()}
        row = delivery(ws, record, "submitted")
        row.next_check = None
        row.run = KIND
        row.scenario = "n8n-" + payload["scenario"]
        row.save(update_fields=["run", "next_check", "scenario"])
        run.enquiry = row
        run.save(update_fields=["enquiry"])
    result = send({**payload, "submitted_at": record["submitted_at"].isoformat()})
    delivery(ws, record, result["transport"])
    ws.enquiry_set.filter(pk=row.pk).update(next_check=None)
    return {**result, "target": payload, "incident": row.pk}


def verify(run):
    if not run.enquiry_id:
        raise Stale("No approved handoff was started.")
    started = monotonic()
    evidence = checked(run.correlation)
    observation = record(
        run.enquiry,
        adapter="n8n → CRM sandbox",
        duration_ms=int((monotonic() - started) * 1000),
        **evidence,
    )
    return {
        "status": observation.status,
        "revision": observation.revision,
        "reason": observation.reason,
        "incident": run.enquiry_id,
        **evidence,
    }
