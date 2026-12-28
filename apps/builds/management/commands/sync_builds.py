"""Sync configured, authenticated GitHub repositories without a browser."""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from rest_framework.exceptions import APIException

from apps.builds.services import allowed, inspect, sync
from apps.workspaces.models import Workspace


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument(
            "--jobs",
            type=int,
            default=0,
            help="Read the job breakdown for up to five recent failures per repository.",
        )

    def handle(self, jobs, **options):
        if settings.DEMO or not 0 <= jobs <= 5:
            raise CommandError("Choose authenticated mode and a job fetch limit from 0 to 5.")
        ws = Workspace.objects.filter(
            source=settings.RELAY_ACTIONS_SOURCE, sandbox=False, snapshot_at__isnull=True
        ).first()
        if not ws or not allowed(ws):
            raise CommandError(
                "Configure an Actions source, allowed repositories and credential first."
            )
        errors = 0
        for repo in allowed(ws):
            try:
                watch = sync(ws, "Build monitor", repo)
                failures = watch.builds.filter(
                    conclusion__in=["failure", "timed_out", "startup_failure"]
                )
                for build in failures.filter(inspected=None).order_by("-updated")[:jobs]:
                    inspect(ws, build)
                self.stdout.write(
                    f"{repo} · {watch.builds.count()} observed attempts · {failures.count()} failed · {watch.builds.exclude(inspected=None).count()} job breakdowns"
                )
            except APIException as e:
                errors += 1
                self.stderr.write(f"{repo} · {e.detail}")
        if errors:
            raise CommandError(f"Failed to sync {errors} repositories.")
