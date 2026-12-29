from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.workflows.triggers import due
from apps.workspaces.models import Workspace
from apps.workspaces.personal import ACTOR


class Command(BaseCommand):
    help = "Queue one pending request per due workflow schedule. Never executes steps."

    def handle(self, *args, **options):
        if not settings.RELAY_PERSONAL:
            raise CommandError("Run inside an isolated local profile.")
        ws = Workspace.objects.get(source=settings.RELAY_ACTIONS_SOURCE)
        self.stdout.write(f"Queued {len(due(ws, ACTOR))} workflows.")
