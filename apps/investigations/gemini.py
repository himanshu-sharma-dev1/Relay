"""Validate a synthetic example before persisting an explicitly supplied key."""

import os
import tempfile
from pathlib import Path

import httpx
from django.conf import settings

from .providers import GEMINI_URL, Provider, Unavailable, complete, validate


def check_key(key):
    if (
        not isinstance(key, str)
        or not key
        or len(key) > 512
        or not key.isascii()
        or not key.isprintable()
        or any(ch.isspace() for ch in key)
    ):
        raise Unavailable("Enter a valid credential.")
    provider = Provider("Gemini", settings.RELAY_GEMINI_MODEL, GEMINI_URL, key)
    evidence = {
        "source": "One matching job is expected.",
        "attempt": "success",
        "crm": {"outcome": "mismatch", "reason": "The CRM job has no assigned owner."},
    }
    checks = {"owner": "Confirm the intended desk and check the assignment rule."}
    try:
        result = complete(provider, evidence, checks)
        validate(result, evidence, checks)
    except (ValueError, KeyError, IndexError, TypeError, AttributeError, httpx.HTTPError):
        raise Unavailable(
            "No valid model response. Check the hosted model name and network."
        ) from None
    return result.get("tokens", 0)


def write_key(path, line):
    with tempfile.NamedTemporaryFile(
        "w", dir=path.parent, prefix=".env.gemini.", delete=False
    ) as temp:
        temp.write(line + "\n")
    try:
        os.replace(temp.name, path)
    finally:
        Path(temp.name).unlink(missing_ok=True)
