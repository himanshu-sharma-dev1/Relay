from unittest.mock import patch

import httpx
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.workspaces.models import Membership, Workspace


class CatalogTests(TestCase):
    url = "/api/v1/plugins"

    def post(self, **data):
        return self.client.post(self.url, data, content_type="application/json")

    @override_settings(
        RELAY_N8N_LAB=True,
        RELAY_HUBSPOT_SOURCE="secret-client",
        RELAY_HUBSPOT_TOKEN="secret-token",
        RELAY_CONNECTOR_PLUGINS={"internal": "private.path"},
    )
    @patch("httpx.Client.get")
    def test_sandbox_fixed_endpoints_and_no_secrets(self, get):
        self.client.post("/api/v1/demo/runs")
        data = self.client.get(self.url).json()
        for secret in ["secret-client", "secret-token", "private.path"]:
            self.assertNotIn(secret, str(data))
        self.assertEqual(data["action"], "lab")
        get.side_effect = [httpx.Response(200), httpx.ConnectError("private error")]
        result = self.post(operation="lab", url="https://other.invalid").json()
        self.assertEqual([t["status"] for t in result["items"]], ["reachable", "unavailable"])
        self.assertNotIn("private error", str(result))
        self.assertEqual(
            [call.args[0] for call in get.call_args_list],
            ["http://127.0.0.1:5679/healthz", "http://127.0.0.1:8766/health"],
        )
        self.assertEqual(self.post(operation="probe", id=3).status_code, 403)

    @override_settings(RELAY_N8N_LAB=False)
    @patch("httpx.Client.get")
    def test_disabled_lab(self, get):
        self.client.post("/api/v1/demo/runs")
        self.assertEqual(self.post(operation="lab").status_code, 403)
        get.assert_not_called()

    @override_settings(
        DEMO=False,
        RELAY_CRM_URLS={"one": "https://private.invalid"},
        RELAY_POSTGRES_DSN="secret-database",
    )
    @patch("apps.console.plugins.lookup")
    def test_live_probe_existing_records_only(self, read):
        user = get_user_model().objects.create_user("operator")
        self.client.force_login(user)
        ws = Workspace.objects.create(source="one", name="Ops")
        member = Membership.objects.create(workspace=ws, user=user, role="viewer")
        entry = ws.enquiry_set.create(external_id="C-1", branch="east", submitted_at=timezone.now())
        peer = Workspace.objects.create(source="two", name="Private")
        foreign = peer.enquiry_set.create(
            external_id="C-2", branch="west", submitted_at=timezone.now()
        )
        self.assertEqual(self.post(operation="probe", id=entry.id).status_code, 403)
        member.role = "operator"
        member.save()
        data = self.client.get(self.url).json()
        self.assertEqual(data["action"], "probe")
        self.assertNotIn("private.invalid", str(data))
        self.assertNotIn("secret-database", str(data))
        self.assertEqual(self.post(operation="probe", id=foreign.id).status_code, 404)
        self.assertEqual(self.post(operation="probe", id=-1).status_code, 400)
        read.assert_not_called()
        read.return_value = dict(
            complete=True,
            fresh=True,
            jobs=[
                dict(
                    job_id="job", enquiry_id=entry.external_id, branch="east", owner="private-owner"
                )
            ],
        )
        result = self.post(operation="probe", id=entry.id).json()
        self.assertEqual(result["items"][0]["status"], "complete")
        self.assertNotIn("private-owner", str(result))
        read.assert_called_once_with("one", "C-1")
        self.assertFalse(entry.observations.exists())
        self.assertTrue(ws.events.filter(actor="operator").exists())
