from uuid import uuid4

from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings

from apps.connectors.tasks import live
from apps.ingestion.models import Enquiry
from apps.operations.models import RoutingRule
from apps.workspaces.models import Membership, Workspace

URL = "/api/v1/pulse"


class ControlTests(TestCase):
    def setUp(self):
        self.client.post("/api/v1/demo/runs")
        self.ws = Workspace.objects.get()
        self.token = str(uuid4())

    def post(self, **extra):
        return self.client.post(
            URL,
            {"count": 12, "pattern": "mixed", "token": self.token, **extra},
            content_type="application/json",
        )

    def test_feed_contains_latest_only_and_excludes_job_data(self):
        data = self.client.get(URL).json()
        self.assertEqual(len(data["items"]), 15)
        self.assertEqual(data["total"], 15)
        self.assertEqual(data["open"], 10)
        self.assertNotIn("desk-a", str(data))
        self.assertNotIn(self.ws.source, str(data))
        self.assertNotIn("digest", str(data))
        row = self.ws.enquiry_set.get(scenario="happy-path")
        self.client.post(
            f"/api/v1/incidents/{row.pk}/simulate",
            {"scenario": "unassigned", "revision": 1},
            content_type="application/json",
        )
        updated = self.client.get(URL).json()
        self.assertEqual(updated["items"][0]["revision"], 2)
        self.assertEqual(updated["items"][0]["status"], "mismatch")
        self.assertEqual(updated["total"], 15)

    def test_burst_idempotency_isolation_and_routing(self):
        RoutingRule.objects.create(
            workspace=self.ws,
            name="Duplicates",
            outcome="duplicate",
            priority="critical",
            minutes=5,
        )
        data = self.post().json()
        self.assertEqual(data["created"], 12)
        self.assertEqual(self.post().json()["created"], 0)
        self.assertEqual(self.post(pattern="outage").status_code, 409)
        self.assertEqual(self.ws.enquiry_set.count(), 27)
        self.assertEqual(self.ws.enquiry_set.values("branch").distinct().count(), 4)
        self.assertTrue(self.ws.enquiry_set.filter(incident__priority="critical").exists())
        self.assertFalse(live().exists())
        other = Client()
        other.post("/api/v1/demo/runs")
        self.assertEqual(other.get(URL).json()["total"], 15)

    def test_strict_limits_and_supported_patterns(self):
        for patch in ({"count": 0}, {"count": 99}, {"pattern": "unknown"}, {"token": None}):
            self.assertEqual(self.post(**patch).status_code, 400)
        for pattern, status in (
            ("outage", "unknown"),
            ("routing", "mismatch"),
            ("healthy", "verified"),
        ):
            self.assertEqual(
                self.post(pattern=pattern, token=str(uuid4()), count=4).status_code, 200
            )
            latest = self.client.get(URL).json()["items"][:4]
            self.assertTrue(all(i["status"] == status for i in latest))

    @override_settings(DEMO=False)
    def test_operator_cannot_inject_into_integration(self):
        operator = get_user_model().objects.create_user("engineer")
        self.client.force_login(operator)
        workspace = Workspace.objects.create(source="real", name="Office")
        Membership.objects.create(user=operator, workspace=workspace, role="operator")
        self.assertEqual(self.post().status_code, 403)
        self.assertFalse(Enquiry.objects.filter(workspace=workspace).exists())
        self.assertEqual(self.client.get(URL).json()["items"], [])
