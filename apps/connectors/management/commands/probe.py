"""Read an explicit, already known test reference without storing customer data."""

from time import monotonic

from django.core.management.base import BaseCommand, CommandError

from apps.connectors.crm import adapter_name, lookup
from apps.workspaces.models import Workspace


class Command(BaseCommand):
    help = "Verify a live connector against an expected test ID. Never prints job fields or tokens."

    def add_arguments(self, parser):
        parser.add_argument("source")
        parser.add_argument("enquiry_id")
        parser.add_argument("--expected", type=int, default=1)

    def handle(self, source, enquiry_id, expected, **options):
        if not Workspace.objects.filter(
            source=source, sandbox=False, snapshot_at__isnull=True
        ).exists():
            raise CommandError("Enroll an integration workspace first.")
        if not 1 <= len(enquiry_id) <= 80 or expected < 0:
            raise CommandError("Use a valid ID and non-negative result count.")
        start = monotonic()
        result = lookup(source, enquiry_id)
        self.stdout.write(f"{adapter_name(source)} · {int(1000 * (monotonic() - start))} ms")
        if not result["fresh"] or not result["complete"]:
            raise CommandError("Read unavailable · " + result.get("issue", "unknown"))
        jobs = result["jobs"]
        unique = {job["job_id"]: job for job in jobs}
        if len(unique) != expected or any(unique[j["job_id"]] != j for j in jobs):
            raise CommandError(
                f"Expected {expected} consistent jobs, found {len(unique)} distinct IDs."
            )
        self.stdout.write(f"Complete read · {len(unique)} distinct jobs")
