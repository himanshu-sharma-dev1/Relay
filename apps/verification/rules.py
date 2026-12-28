"""Version 1 of the outcome contract. No storage or model calls."""

from dataclasses import dataclass

DEADLINE = 300


@dataclass(frozen=True)
class Outcome:
    status: str
    reason: str


def decide(*, enquiry_id, branch, age_seconds, complete, fresh, jobs):
    if not enquiry_id or not complete or not fresh:
        return Outcome("unknown", "A complete, fresh CRM lookup is required.")
    matches = {}
    for job in jobs:
        if job["enquiry_id"] != enquiry_id:
            continue
        key = job["job_id"]
        if not key or (key in matches and matches[key] != job):
            return Outcome("unknown", "The CRM returned conflicting job versions.")
        matches[key] = job
    if len(matches) > 1:
        return Outcome("duplicate", "Several jobs share the same enquiry ID.")
    job = next(iter(matches.values()), None)
    if job and job["branch"] == branch and (job["owner"] or "").strip():
        return Outcome("verified", "One matching job has the right branch and an owner.")
    if age_seconds < DEADLINE:
        return Outcome("pending", "The five-minute handoff window is still open.")
    if not job:
        return Outcome("missing", "No matching job was found after the deadline.")
    if job["branch"] != branch:
        return Outcome("mismatch", "The CRM assigned the wrong branch.")
    return Outcome("mismatch", "The CRM job has no assigned owner.")


def receipt_outcome(outcome):
    """Use Fielddesk language while keeping the same five-minute outcome rules."""
    reasons = {
        "verified": "The reviewed draft matches the original request and a checked run.",
        "pending": "Waiting up to five minutes for a reviewed draft in Fielddesk.",
        "missing": "No reviewed draft was returned to Fielddesk within five minutes.",
        "unknown": "The source or return could not be verified. Inspect Fielddesk before retrying.",
    }
    return Outcome(outcome.status, reasons.get(outcome.status, outcome.reason))
