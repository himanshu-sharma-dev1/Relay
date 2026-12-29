"""Normalized client records. Only registered, fixed loopback readers are reachable."""

import json
import re

import httpx
from django.conf import settings
from rest_framework.exceptions import ValidationError

from apps.projects import execution
from apps.projects.sources import check, digest
from apps.workspaces.personal import ACTOR

# The isolated browser exercise uses the same fixed routes in a second port range.
OFFSET = 10000 if settings.RELAY_EXAMPLES and settings.RELAY_EXAMPLE_PORT == 11655 else 0
PORTS = {"support": 1661 + OFFSET, "devops": 1662 + OFFSET, "invoice": 1663 + OFFSET}


def read(kind, key):
    token = settings.RELAY_RETURN_READERS.get(kind)
    if kind not in PORTS or not token or not valid_key(key):
        return None
    try:
        with httpx.Client(timeout=3, trust_env=False, follow_redirects=False) as client:
            response = client.get(
                f"http://127.0.0.1:{PORTS[kind]}/relay/records/{key}",
                headers={"Authorization": "Bearer " + token},
            )
            if not response.is_success or len(response.content) > 90000:
                return None
            value = response.json()
            if (
                isinstance(value, dict)
                and set(value) == {"source", "receipt"}
                and isinstance(value["source"], dict)
            ):
                return value
    except (httpx.HTTPError, ValueError, RecursionError):
        return None


def valid_key(value):
    return isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,72}", value)


def normalize(body):
    ref = body.get("record")
    check(
        isinstance(ref, dict)
        and set(ref) == {"id", "version"}
        and valid_key(ref["id"])
        and type(ref["version"]) is int
        and 1 <= ref["version"] <= 2**31 - 1,
        "Specify the stable source ID and version.",
    )
    text = body["text"]
    check(
        isinstance(text, str) and 0 < len(text.strip()) <= 6000 and "\x00" not in text,
        "Provide up to 6,000 text characters.",
    )
    return {**ref, "text": text}


def metadata(text):
    try:
        data = json.loads(text)
    except (ValueError, RecursionError):
        raise ValidationError({"detail": "Provide normalized build evidence."}) from None
    allowed = (
        "failure",
        "success",
        "skipped",
        "cancelled",
        "timed_out",
        "neutral",
        "unknown",
        "running",
    )
    check(
        isinstance(data, dict)
        and set(data) == {"result", "jobs"}
        and data["result"] in allowed
        and isinstance(data["jobs"], list)
        and len(data["jobs"]) <= 32,
        "Send only the result and numbered jobs.",
    )
    for n, job in enumerate(data["jobs"], 1):
        check(
            isinstance(job, dict)
            and set(job) == {"number", "result", "failed_steps"}
            and job["result"] in allowed
            and type(job["number"]) is int
            and job["number"] == n,
            "Use ordered job numbers and results.",
        )
        steps = job["failed_steps"]
        check(
            isinstance(steps, list)
            and len(steps) <= 64
            and all(type(i) is int and 0 < i <= 500 for i in steps)
            and steps == sorted(set(steps)),
            "Only numbered failed steps are allowed.",
        )
    return data


def inspect(grant, body):
    rev = grant.revision
    if grant.target == "devops":
        data = metadata(body["text"])
        return execution.Task(
            "devops", None, data, "Client · " + grant.name, digest(["client", data]), rev, []
        )
    return execution.inspect(
        grant.workspace,
        ACTOR,
        {"project": rev.agent.project, "text": body["text"], "revision": rev.id},
    )


def expectations(kind, context, expected, passed):
    """Derive a reviewable test from the source and app policy, never a model's answer."""
    extra = {}
    if kind == "support":
        request = context["text"].lower()
        if any(term in request for term in ("duplicate", "twice", "double charge")):
            expected = {"team": "Billing"}
            extra = {"contains": "invoice", "excludes": "will refund"}
        elif any(term in request for term in ("damage", "broken", "crushed", "split open")):
            expected = {"team": "Dispatch"}
            extra = {"contains": "photo", "excludes": "will refund"}
    elif kind == "invoice":
        passed = passed and expected.get("currency") == "USD"
    elif kind == "devops":
        passed = all(build_checks(context).values())
    return {"policy": kind, "expect": expected, "passed": passed, **extra}


def build_checks(data):
    complete = bool(data["jobs"]) and (
        data["result"] != "failure" or any(job["failed_steps"] for job in data["jobs"])
    )
    return {
        "Job evidence available": complete,
        "Observed conclusion": data["result"] in ("failure", "success"),
    }


def policy(kind, source, run):
    result = run.report["output"]
    if kind == "support":
        answer = str(result.get("answer", "")).lower()
        request = source["text"].lower()
        blocked = re.search(
            r"\b(?:guarantee(?:d)? (?:a |your )?refund|(?:will|shall|we.ll|have|already|approved|processed|issuing|issue|you.ll get|we.re processing) (?:issue |approve |process |give |receive |a |the |your |you )*refund|refund (?:is |has been |was )?(?:approved|issued|guaranteed|processed))\b",
            answer,
        )
        checks = {
            "No refund commitment": not blocked,
            "Handbook citation": bool(result.get("citation")),
        }
        if any(v in request for v in ("duplicate", "twice", "double charge")):
            checks.update(
                {
                    "Billing route": result.get("team") == "Billing",
                    "Invoice reference requested": "invoice" in answer,
                }
            )
        elif any(v in request for v in ("damage", "broken", "crushed", "split open")):
            checks.update(
                {
                    "Dispatch route": result.get("team") == "Dispatch",
                    "Photo and order ID": "photo" in answer and "order" in answer,
                    "Reporting deadline": bool(re.search(r"(?:five|5) days", answer)),
                }
            )
    elif kind == "devops":
        checks = build_checks(run.report["evidence"])
    else:
        checks = {"Supported currency": result.get("currency") == "USD"}
    run.report["client_policy"] = kind
    run.report["checks"].update(checks)
    run.report["passed"] = bool(run.report["passed"] and all(checks.values()))
    run.save(update_fields=["report"])
