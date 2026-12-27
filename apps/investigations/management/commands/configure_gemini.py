"""Validate a hosted Gemini credential with one synthetic example before saving."""

import getpass
import os
import tempfile
from pathlib import Path

import httpx
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.investigations.providers import GEMINI_URL, Provider, Unavailable, complete, validate


class Command(BaseCommand):
    help = "Check a Gemini key using one synthetic question. Use --save for this local checkout."

    def add_arguments(self, parser):
        parser.add_argument("--save", action="store_true")
        parser.add_argument(
            "--current", action="store_true", help="Test the configured key instead of prompting."
        )

    def handle(self, save, current, **options):
        key = (
            settings.RELAY_GEMINI_KEY
            if current
            else getpass.getpass("Gemini API key (hidden): ").strip()
        )
        if not key or len(key) > 512 or not key.isascii() or any(ch.isspace() for ch in key):
            raise CommandError("Enter a valid credential.")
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
        except Unavailable as exc:
            raise CommandError(str(exc)) from None
        except (ValueError, KeyError, IndexError, TypeError, AttributeError, httpx.HTTPError):
            raise CommandError(
                "No valid model response. Check the hosted model name and network."
            ) from None
        if save:
            target = settings.BASE_DIR / ".env.gemini"
            with tempfile.NamedTemporaryFile(
                "w", dir=settings.BASE_DIR, prefix=".env.gemini.", delete=False
            ) as temp:
                temp.write("GEMINI_API_KEY=" + key + "\n")
            try:
                os.replace(temp.name, target)
            finally:
                Path(temp.name).unlink(missing_ok=True)
            self.stdout.write("Saved an owner-only credential file. Restart Relay to apply it.")
        self.stdout.write("Gemini returned a validated diagnostic question.")
