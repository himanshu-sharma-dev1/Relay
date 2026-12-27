from django.core.management.base import BaseCommand, CommandError

from apps.verification.rules import decide
from apps.verification.scenarios import fixtures


class Command(BaseCommand):
    help = "Replay the synthetic acceptance suite without network or database writes"

    def handle(self, **kwargs):
        failures = 0
        for case in fixtures():
            actual = decide(
                **{
                    k: case[k]
                    for k in ("enquiry_id", "branch", "age_seconds", "complete", "fresh", "jobs")
                }
            )
            self.stdout.write(f"{case['case_id']}: {actual.status} (expected {case['expected']})")
            failures += actual.status != case["expected"]
        if failures:
            raise CommandError(f"{failures} cases failed")
