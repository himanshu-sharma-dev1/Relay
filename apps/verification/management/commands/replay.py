import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from rest_framework.exceptions import ValidationError

from apps.verification.suites import Pack, builtins, run, validate


class Command(BaseCommand):
    help = "Check a scenario pack offline and fail on any unexpected outcome."

    def add_arguments(self, parser):
        parser.add_argument("--file", help="Optional scenario pack exported from Relay.")
        parser.add_argument("--json", action="store_true", help="Print a machine-readable result.")

    def handle(self, **options):
        try:
            data = builtins()
            if options["file"]:
                with Path(options["file"]).open("rb") as stream:
                    raw = stream.read(120001)
                if len(raw) > 120000:
                    raise CommandError("Use a scenario pack up to 120 KB.")
                data = json.loads(raw)
            report = run(validate(Pack(data=data)))
        except (OSError, ValueError, RecursionError):
            raise CommandError("Could not read the scenario file as JSON.") from None
        except ValidationError as exc:
            raise CommandError(str(exc.detail["detail"])) from None
        if options["json"]:
            self.stdout.write(json.dumps(report))
        else:
            for case in report["results"]:
                self.stdout.write(
                    f"{case['name']} · {case['actual']} (expected {case['expected']})"
                )
        failures = len(report["results"]) - report["passed"]
        if failures:
            raise CommandError(f"{failures} cases failed")
