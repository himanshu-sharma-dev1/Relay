import re

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.workspaces.models import Membership, Workspace
from apps.workspaces.team import persist


class Command(BaseCommand):
    help = "Enroll an existing Django user in a live workspace, or update membership."

    def add_arguments(self, parser):
        parser.add_argument("username")
        parser.add_argument("--source", default="form")
        parser.add_argument("--name", default="Service desk")
        parser.add_argument("--role", choices=Membership.Role.values, default="operator")

    @transaction.atomic
    def handle(self, username, source, name, role, **kwargs):
        user = get_user_model().objects.filter(username=username, is_active=True).first()
        if not user:
            raise CommandError("Create an active Django user first.")
        if not re.fullmatch("[A-Za-z0-9_-]{1,64}", source) or not name.strip() or len(name) > 100:
            raise CommandError("Choose a valid source slug and workspace name.")
        ws, _ = Workspace.objects.select_for_update().get_or_create(
            source=source, defaults={"name": name.strip()}
        )
        if ws.sandbox or ws.snapshot_at:
            raise CommandError("Use a dedicated integration workspace.")
        member = Membership.objects.select_for_update().filter(workspace=ws, user=user).first()
        if member is None:
            member = Membership(workspace=ws, user=user)
        else:
            member.version += 1
        member.active = True
        member.role = role
        persist(member, "Server admin", "Enrolled member")
        self.stdout.write(f"{username} enrolled in {ws.name} as {role}")
