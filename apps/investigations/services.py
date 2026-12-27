"""A report is bound to a single immutable observation, even across slow calls."""

from time import monotonic

import httpx
from django.db import transaction

from apps.incidents.models import Activity
from apps.ingestion.models import Enquiry
from apps.recovery.services import Stale

from .models import Report
from .providers import Unavailable, configured, permitted, recommend, validate

CHECKS = {
    "verified": {
        "close": "Keep the verified record. Do not create another job.",
        "review": "Check transport logs before closing the warning.",
    },
    "pending": {"wait": "Wait for the handoff window to close."},
    "duplicate": {
        "compare": "Compare the destination IDs with the dispatcher. Do not merge automatically."
    },
    "unknown": {
        "access": "Check connector access and freshness before retrying.",
        "key": "Confirm the source correlation key with the operator.",
        "versions": "Compare conflicting record versions with the CRM operator.",
    },
    "missing": {
        "trigger": "Check whether automation started for this enquiry.",
        "lookup": "Confirm the destination index is current before proposing a new job.",
    },
    "mismatch": {
        "branch": "Confirm the requested branch and ask the dispatcher to reroute.",
        "owner": "Confirm the intended desk and check the assignment rule.",
    },
}


def choices_for(row, obs, attempt):
    checks = CHECKS[obs.status]
    if obs.status == "mismatch":
        key = "branch" if "branch" in obs.reason else "owner"
        if key == "owner" and row.workspace.sandbox:
            return {"owner": "Confirm the intended desk and preview assignment."}
    elif obs.status == "unknown":
        key = (
            "key"
            if obs.issue == "missing_key"
            else "versions"
            if obs.complete and obs.fresh
            else "access"
        )
    elif obs.status == "verified":
        key = "review" if attempt in ("timeout", "error") else "close"
    elif obs.status == "missing" and attempt == "success":
        return {"lookup": checks["lookup"], "trigger": checks["trigger"]}
    else:
        return checks
    return {key: checks[key]}


def investigate(row, actor, revision=None):
    started = monotonic()
    obs = row.observations.last()
    if not obs or (revision is not None and obs.revision != revision):
        raise Stale()
    delivery = row.deliveries.last()
    attempt = (
        delivery.attempt
        if delivery
        and delivery.attempt in {"success", "timeout", "submitted", "error", "no_trigger"}
        else "unknown"
    )
    facts = {
        "source": f"{row.external_id} requested {row.branch}.",
        "attempt": f"Last delivery: {attempt}." if delivery else "No attempt was supplied.",
        "crm": obs.reason,
    }
    choices = choices_for(row, obs, attempt)
    choice = next(iter(choices))
    mode = "Rules"
    citations = list(facts)
    draft = None
    provider = configured()
    fallback = None
    tokens = 0
    if permitted(row.workspace):
        # Only enums and a fixed decision-table reason leave the process.
        data = {
            "source": "One job with a matching branch and an owner is expected.",
            "attempt": attempt,
            "crm": {"outcome": obs.status, "reason": obs.reason, "issue": obs.issue or None},
        }
        try:
            suggestion = recommend(data, choices)
            if suggestion is not None:
                choice, citations, draft = validate(suggestion, facts, choices)
                tokens = suggestion.get("tokens", 0)
                mode = "Model + rules"
        except Unavailable as error:
            fallback = str(error)
        except httpx.HTTPError:
            fallback = "The provider was unavailable. The evidence and checks are still usable."
        except (ValueError, KeyError, TypeError, IndexError, AttributeError):
            fallback = "The response failed the evidence or safety checks."
    if fallback:
        mode = "Rules · provider fallback"
    duration = int((monotonic() - started) * 1000)
    payload = {
        "citations": citations,
        "mode": mode,
        "facts": facts,
        "next": choices[choice],
        "revision": obs.revision,
        "question": draft,
        "durationMs": duration,
        "tokens": tokens,
        "fallback": fallback,
        "references": {
            "source": f"SRC-{row.pk}",
            "attempt": f"EVT-{delivery.pk}" if delivery else "No event",
            "crm": f"CRM-{obs.revision}",
        },
        "provider": provider.name if provider and permitted(row.workspace) else None,
        "model": provider.model if provider and permitted(row.workspace) else None,
    }
    with transaction.atomic():
        current = Enquiry.objects.select_for_update().filter(pk=row.pk).first()
        if (
            not current
            or current.observations.last() != obs
            or current.deliveries.last() != delivery
        ):
            raise Stale()
        Activity.objects.create(
            enquiry=row, actor=actor, action=f"Investigated revision {obs.revision} · {mode}"
        )
        Report.objects.create(
            observation=obs, actor=actor, payload=payload, duration_ms=duration, prompt_version=2
        )
    return payload
