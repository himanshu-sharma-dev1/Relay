"""Run explicitly after the frontend build with manage.py test tests.browser_team."""

import os
import secrets
import subprocess
from io import StringIO

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.staticfiles.testing import StaticLiveServerTestCase
from django.core.management import call_command
from django.test import override_settings

from apps.recovery.models import Plan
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
        self.exercise("team", RELAY_TEST_LOGIN=manager.username, RELAY_TEST_PASSWORD=login)
        result = Membership.objects.get(workspace=office, user=colleague)
        self.assertTrue(result.active)
        self.assertEqual(result.role, "viewer")
        self.assertEqual(office.events.count(), 4)
        self.assertFalse(external.events.exists())

    def test_independent_review(self):
        env = {}
        for role in ("operator", "reviewer"):
            password = secrets.token_urlsafe(26)
            get_user_model().objects.create_user(role, password=password)
            call_command(
                "enroll",
                role,
                source="shared",
                name="Training desk",
                training=True,
                role=role,
                stdout=StringIO(),
            )
            env["RELAY_" + role.upper() + "_PASSWORD"] = password
        self.exercise("review", **env)
        plan = Plan.objects.get()
        self.assertEqual(plan.proposer.username, "operator")
        self.assertEqual(plan.reviewer.username, "reviewer")
        self.assertEqual(plan.state, "verified")

    def test_build_monitor(self):
        from unittest.mock import patch

        import httpx

        from tests.test_builds import JOB, RUN

        login = secrets.token_urlsafe(24)
        manager = get_user_model().objects.create_user("manager", password=login)
        office = Workspace.objects.create(name="Testing", source="builds")
        Membership.objects.create(user=manager, workspace=office, role="manager")

        def exchange(client, request, **kwargs):
            self.assertEqual(request.url.host, "api.github.com")
            self.assertNotIn("authorization", request.headers)
            success = {**RUN, "run_number": 19, "id": 654322, "conclusion": "success"}
            data = {"total_count": 2, "workflow_runs": [RUN, success]}
            if request.url.path.endswith("/jobs"):
                data = {"total_count": 1, "jobs": [JOB]}
            return httpx.Response(200, request=request, json=data)

        with patch("httpx.Client.send", exchange):
            self.exercise("builds", RELAY_TEST_LOGIN=manager.username, RELAY_TEST_PASSWORD=login)
        self.assertEqual(office.watches.get().builds.get(number=18).note, "Check compiler version")

    @override_settings(
        RELAY_PERSONAL=True, RELAY_ACTIONS_SOURCE="engineering", RELAY_GEMINI_KEY="fixture"
    )
    def test_ai_projects(self):
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import patch

        from apps.investigations.providers import Provider
        from apps.workspaces.personal import ACTOR, ticket

        user = get_user_model().objects.create_user(ACTOR)
        ws = Workspace.objects.create(name="Team", source="engineering")
        Membership.objects.create(user=user, workspace=ws, role="manager")
        usage = {"prompt_tokens": 111, "completion_tokens": 34}
        answers = [
            (
                {
                    "category": "billing",
                    "citation": "billing",
                    "reply": "Please provide a reference.",
                },
                usage,
            ),
            ({"score": 5, "reason": "Correct route."}, usage),
        ]

        def model(provider, prompt, body, *args):
            if "references" in body:
                return {
                    "answer": "Report damage within five days.",
                    "citation": body["references"][0]["ref"],
                    "team": "Dispatch",
                }, usage
            if not answers and "text" in body and "Invoice" in body["text"]:
                return {
                    "invoice": "EX-4002",
                    "currency": "USD",
                    "subtotal": 21000,
                    "tax": 1200,
                    "total": 22200,
                }, usage
            return answers.pop(0)

        provider = Provider("Gemini", "test", "https://example.invalid", "fixture")
        with (
            TemporaryDirectory() as root,
            patch("apps.projects.sources.folder", return_value=Path(root)),
            patch("apps.projects.runtime.configured", return_value=provider),
            patch("apps.projects.views.configured", return_value=provider),
            patch("apps.projects.runtime.structured", side_effect=model),
        ):
            self.exercise("projects", RELAY_TEST_PAIR=ticket(user))
        self.assertEqual(ws.project_runs.count(), 12)
        self.assertTrue(all(r.report["passed"] for r in ws.project_runs.all()))

    @override_settings(
        RELAY_PERSONAL=True, RELAY_ACTIONS_SOURCE="engineering", RELAY_GEMINI_KEY="fixture"
    )
    def test_feature_lab(self):
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import patch

        from apps.workspaces.personal import ACTOR, ticket

        user = get_user_model().objects.create_user(ACTOR)
        ws = Workspace.objects.create(name="Feature lab", source="engineering")
        Membership.objects.create(user=user, workspace=ws, role="manager")
        usage = {"prompt_tokens": 80, "completion_tokens": 18}

        def answer(provider, prompt, body, *args):
            if "allowed" in body:
                return {"tool": "knowledge"}, usage
            return {
                "answer": "Report within five days with a photo and order ID.",
                "team": "Dispatch",
                "citation": body["references"][0]["ref"],
            }, usage

        with (
            TemporaryDirectory() as root,
            patch("apps.projects.sources.folder", return_value=Path(root)),
            patch("apps.projects.selection.structured", side_effect=answer),
            patch("apps.projects.runtime.structured", side_effect=answer),
        ):
            self.exercise("feature-lab", RELAY_TEST_PAIR=ticket(user))
        self.assertTrue(ws.tool_events.filter(tool="mcp_orders", status="ok").exists())
        self.assertTrue(ws.project_runs.filter(retained_input__isnull=False).exists())

    @override_settings(RELAY_PERSONAL=True, RELAY_ACTIONS_SOURCE="engineering", RELAY_GEMINI_KEY="")
    def test_starter(self):
        from unittest.mock import patch

        from apps.workspaces.personal import ACTOR, ticket

        user = get_user_model().objects.create_user(ACTOR)
        ws = Workspace.objects.create(name="Workspace", source="engineering")
        Membership.objects.create(user=user, workspace=ws, role="manager")
        from pathlib import Path
        from tempfile import TemporaryDirectory

        with (
            TemporaryDirectory() as root,
            patch("apps.projects.sources.folder", return_value=Path(root)),
            patch("apps.projects.runtime.structured") as provider,
        ):
            self.exercise("starter", RELAY_TEST_PAIR=ticket(user))
            self.assertFalse(provider.called)
        self.assertEqual(ws.custom_agents.count(), 3)
        self.assertEqual(ws.enquiry_set.count(), 4)
        self.assertEqual(ws.evaluation_sets.count(), 2)
        self.assertFalse(ws.project_runs.exists())

    def exercise(self, script, **values):
        env = {
            key: os.environ[key]
            for key in ("PATH", "TMPDIR", "HOME", "RELAY_BROWSER", "RELAY_SCREENSHOTS")
            if key in os.environ
        }
        env.update(RELAY_URL=self.live_server_url, **values)
        subprocess.run(
            ["node", f"frontend/{script}.e2e.mjs"],
            cwd=settings.BASE_DIR,
            env=env,
            check=True,
            timeout=100,
        )
