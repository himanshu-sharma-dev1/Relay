from unittest.mock import patch

import httpx
from django.test import Client, override_settings

from apps.investigations.providers import Provider

from .test_studio_agents import ROOT, PersonalCase


class ConnectionChecks(PersonalCase):
    def check_service(self, name):
        result = self.post("connection-checks", "check", service=name)
        self.assertEqual(result.status_code, 200)
        data = result.json()
        self.assertEqual(data["service"], name)
        self.assertIn("checked", data)
        self.assertGreaterEqual(data["ms"], 0)
        self.assertNotIn("never-return", str(data))
        return data["state"]

    @patch("apps.connectors.diagnostics.httpx.get")
    @patch("apps.connectors.diagnostics.configured")
    def test_metadata_matches_exact_model_and_never_leaks_remote_errors(self, configured, get):
        model = "gemini-3.5-flash-lite"
        configured.return_value = Provider(
            "Gemini", model, "https://untrusted.invalid", "never-return"
        )
        data = {"name": "models/" + model, "supportedGenerationMethods": ["generateContent"]}
        get.return_value = httpx.Response(200, json=data)
        self.assertEqual(self.check_service("gemini"), "reachable")
        self.assertEqual(
            get.call_args.args[0],
            "https://generativelanguage.googleapis.com/v1beta/models/" + model,
        )
        self.assertFalse(get.call_args.kwargs["follow_redirects"])
        for status, expected in [
            (200, "unavailable"),
            (401, "denied"),
            (403, "denied"),
            (429, "limited"),
            (503, "unavailable"),
        ]:
            get.return_value = httpx.Response(status, json={**data, "name": "never-return"})
            self.assertEqual(self.check_service("gemini"), expected)
        get.side_effect = httpx.ConnectTimeout("never-return")
        self.assertEqual(self.check_service("gemini"), "unavailable")
        configured.return_value = Provider("Gemini", model, "", "")
        get.reset_mock()
        self.assertEqual(self.check_service("gemini"), "missing")
        get.assert_not_called()

    @override_settings(RELAY_EXAMPLES=True)
    @patch("apps.connectors.diagnostics.httpx.get")
    @patch("apps.connectors.diagnostics.actions.read")
    def test_practice_never_probes_real_accounts(self, read, get):
        self.assertEqual(self.check_service("gemini"), "scripted")
        self.assertEqual(self.check_service("github"), "scripted")
        read.assert_not_called()
        get.assert_not_called()

    @override_settings(
        RELAY_ACTIONS_REPOSITORIES=["test/workflows"], RELAY_ACTIONS_TOKEN="never-return"
    )
    @patch("apps.connectors.diagnostics.actions.read")
    def test_watch_is_allowlisted_and_check_does_not_sync(self, read):
        self.ws.watches.create(managed=True, repo="other/team")
        self.assertEqual(self.check_service("github"), "missing")
        read.assert_not_called()
        watch = self.ws.watches.create(managed=True, repo="test/workflows")
        read.return_value = ([{"private": "never-return"}], 1)
        self.assertEqual(self.check_service("github"), "reachable")
        read.assert_called_once_with("test/workflows", "never-return")
        watch.refresh_from_db()
        self.assertIsNone(watch.synced)
        self.assertFalse(watch.builds.exists())

    @patch("apps.connectors.diagnostics.mcp_reads.discovery")
    @patch("apps.connectors.diagnostics.dispatch.check_lab")
    @override_settings(RELAY_WORKFLOW_LAB=True)
    def test_practice_health_is_not_a_delivery_or_an_approval(self, lab, tools):
        tools.return_value = {"approved": False, "schema": "never-return"}
        self.assertEqual(self.check_service("mcp"), "review")
        self.assertFalse(self.ws.tool_approvals.exists())
        lab.return_value = {"n8n": True, "crm": False}
        self.assertEqual(self.check_service("lab"), "unavailable")
        lab.return_value = {"n8n": True, "crm": True}
        self.assertEqual(self.check_service("lab"), "reachable")
        self.assertFalse(self.ws.events.exists())

    def test_owner_only_and_no_user_supplied_target(self):
        for extra in [{"url": "https://example.com"}, {"model": "other"}, {"service": "unlisted"}]:
            self.assertEqual(
                self.post(
                    "connection-checks", "check", **{"service": "gemini", **extra}
                ).status_code,
                400,
            )
        self.assertEqual(self.client.get(ROOT + "connection-checks").status_code, 405)
        self.assertEqual(
            Client(HTTP_HOST="127.0.0.1")
            .post(
                ROOT + "connection-checks",
                {"op": "check", "service": "lab"},
                content_type="application/json",
            )
            .status_code,
            403,
        )
        with override_settings(DEMO=True):
            self.assertEqual(
                self.post("connection-checks", "check", service="lab").status_code, 403
            )
