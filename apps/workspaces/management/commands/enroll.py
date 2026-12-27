from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.workspaces.models import Membership, Workspace


class Command(BaseCommand):
    help = "Enroll an existing Django user in a single integration workspace."

    def add_arguments(self, parser):
        parser.add_argument("username")
        parser.add_argument("--source", default="form")
        parser.add_argument("--name", default="Service desk")
        parser.add_argument("--role", choices=Membership.Role.values, default="operator")

    @transaction.atomic
    def handle(self, username, source, name, role, **kwargs):
        user = get_user_model().objects.filter(username=username).first()
        if not user:
            raise CommandError("Create a Django user first.")
        ws, _ = Workspace.objects.get_or_create(source=source, defaults={"name": name})
        if (
            ws.sandbox
            or ws.snapshot_at
            or Membership.objects.filter(user=user).exclude(workspace=ws).exists()
        ):
            raise CommandError("Use a dedicated integration workspace and user.")
        Membership.objects.update_or_create(workspace=ws, user=user, defaults={"role": role})
        self.stdout.write(f"{username} enrolled in {ws.name} as {role}")
