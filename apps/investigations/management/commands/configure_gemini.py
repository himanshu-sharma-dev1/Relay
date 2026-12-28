"""Validate one hosted Gemini credential without displaying or copying a pool."""

import getpass
import json
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.investigations.gemini import check_key, write_key
from apps.investigations.providers import KeyRejected, Unavailable


def read_pool(path):
    try:
        with Path(path).expanduser().open("rb") as handle:
            data = json.loads(handle.read(32769))
        if not isinstance(data, list) or not 1 <= len(data) <= 16:
            raise ValueError()
        keys = []
        for item in data:
            key = item.get("key") if isinstance(item, dict) else item
            if not isinstance(key, str) or not key.strip() or len(key) > 512:
                raise ValueError()
            keys.append(key.strip())
        return list(dict.fromkeys(keys))
    except (OSError, ValueError, RecursionError):
        raise CommandError(
            "Provide a local JSON array with 1–16 Gemini keys or project entries."
        ) from None


class Command(BaseCommand):
    help = "Check a Gemini key using one synthetic question. Use --save for this local checkout."

    def add_arguments(self, parser):
        parser.add_argument("--save", action="store_true")
        group = parser.add_mutually_exclusive_group()
        group.add_argument("--current", action="store_true", help="Check the configured key.")
        group.add_argument(
            "--pool",
            type=str,
            help="Read a local Gemini JSON key list. Stop at the first validated key.",
        )

    def handle(self, save, current, pool, **options):
        if pool:
            keys = read_pool(pool)
        else:
            keys = [
                settings.RELAY_GEMINI_KEY
                if current
                else getpass.getpass("Gemini API key (hidden): ").strip()
            ]
        for key in keys:
            try:
                check_key(key)
                break
            except KeyRejected:
                continue
            except Unavailable as exc:
                raise CommandError(str(exc)) from None
        else:
            raise CommandError(
                f"Gemini rejected {len(keys)} distinct credential(s). Check the linked service accounts."
            )
        if save:
            write_key(settings.BASE_DIR / ".env.gemini", "GEMINI_API_KEY=" + key)
            self.stdout.write("Saved an owner-only credential file. Restart Relay to apply it.")
        self.stdout.write("Gemini returned a validated diagnostic question.")
