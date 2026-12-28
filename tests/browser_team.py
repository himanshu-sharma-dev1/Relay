"""Run explicitly after the frontend build with manage.py test tests.browser_team."""

import os
import secrets
import subprocess

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.staticfiles.testing import StaticLiveServerTestCase
from django.test import override_settings

from apps.workspaces.models import Membership, Workspace


@override_settings(DEMO=False)
class TeamBrowserTest(StaticLiveServerTestCase):
    host = "127.0.0.1"

    def test_team_browser(self):
        login = secrets.token_urlsafe(26)
        manager = get_user_model().objects.create_user("case-lead", password=login)
        colleague = get_user_model().objects.create_user("dispatcher")
        office = Workspace.objects.create(name="North desk", source="north")
        external = Workspace.objects.create(name="West desk", source="west")
        Membership.objects.create(user=manager, workspace=office, role="manager")
        Membership.objects.create(user=manager, workspace=external, role="viewer")
        env = {
            key: os.environ[key]
            for key in ("PATH", "TMPDIR", "HOME", "RELAY_BROWSER", "RELAY_SCREENSHOTS")
            if key in os.environ
        }
        env.update(
            RELAY_URL=self.live_server_url,
            RELAY_TEST_LOGIN=manager.username,
            RELAY_TEST_PASSWORD=login,
        )
        subprocess.run(
            ["node", "frontend/team.e2e.mjs"],
            cwd=settings.BASE_DIR,
            env=env,
            check=True,
            timeout=100,
        )
        result = Membership.objects.get(workspace=office, user=colleague)
        self.assertTrue(result.active)
        self.assertEqual(result.role, "viewer")
        self.assertEqual(office.events.count(), 4)
        self.assertFalse(external.events.exists())
