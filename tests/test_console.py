from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings
from django.utils import timezone

from apps.ingestion.models import Enquiry
from apps.recovery.models import Plan
from apps.workspaces.models import Membership, Workspace


class ConsoleTests(TestCase):
    def setUp(self):
        self.assertEqual(self.client.post("/api/v1/demo/runs").status_code, 200)
        self.row = Enquiry.objects.get(scenario="no-owner")
        self.path = f"/api/v1/incidents/{self.row.pk}"

    def act(self, action, **extra):
        return self.client.post(
            self.path + "/" + action, {"revision": 1, **extra}, content_type="application/json"
        )

    def test_isolation(self):
        other = Client()
        other.post("/api/v1/demo/runs")
        self.assertEqual(other.get(self.path).status_code, 404)
        self.assertEqual(
            other.post(self.path + "/assign", {}, content_type="application/json").status_code, 404
        )
        self.client.post("/api/v1/demo/runs")
        self.assertEqual(Workspace.objects.count(), 2)

    def test_csrf(self):
        c = Client(enforce_csrf_checks=True)
        c.cookies = self.client.cookies.copy()
        self.assertEqual(c.post("/api/v1/demo/runs").status_code, 403)
        self.assertEqual(
            c.post(self.path + "/assign", {}, content_type="application/json").status_code, 403
        )

    def test_readback(self):
        self.assertEqual(self.act("preview").status_code, 200)
        self.act("preview")
        p = Plan.objects.get()
        self.assertEqual(self.act("approve", reason="Checked", plan=p.pk).status_code, 200)
        self.assertEqual(self.row.observations.last().status, "verified")
        self.assertEqual(self.act("approve", reason="Checked", plan=p.pk).status_code, 409)
        self.assertEqual(self.row.observations.count(), 2)

    def test_reject_change(self):
        self.act("preview")
        plan = Plan.objects.get()
        self.row.snapshot.jobs = []
        self.row.snapshot.save()
        self.assertEqual(self.act("approve", reason="reviewed", plan=plan.pk).status_code, 409)

    def test_expiry(self):
        self.act("preview")
        Plan.objects.update(expires_at=timezone.now())
        self.assertEqual(
            self.act("approve", reason="checked", plan=Plan.objects.get().pk).status_code, 409
        )

    def test_cancel(self):
        self.act("preview")
        self.assertEqual(
            self.act("cancel", reason="skip", plan=Plan.objects.get().pk).status_code, 200
        )
        self.assertIsNone(self.client.get(self.path).json()["plan"])

    @patch("apps.investigations.services.recommend")
    def test_evidence(self, recommend):
        recommend.return_value = {"check": "owner", "citations": ["crm", "other"]}
        self.assertIn("fallback", self.act("investigate").json()["mode"])
        recommend.return_value = {"check": "owner", "citations": ["crm"]}
        self.assertEqual(self.act("investigate").json()["mode"], "Model + rules")

    @override_settings(DEMO=False)
    def test_live_permissions(self):
        ws = Workspace.objects.create(name="Read only", source="private")
        user = get_user_model().objects.create_user("operator")
        Membership.objects.create(user=user, workspace=ws, role="viewer")
        self.client.force_login(user)
        self.assertEqual(self.client.post("/api/v1/demo/runs").status_code, 403)
        self.assertEqual(self.client.get(self.path).status_code, 404)
        self.assertEqual(self.client.get("/api/v1/outcomes").json()["rows"], [])

    def test_inject_recover(self):
        self.act("preview")
        self.assertEqual(self.act("simulate", scenario="disconnected").status_code, 200)
        self.assertEqual(self.row.observations.last().status, "unknown")
        self.assertIsNone(self.client.get(self.path).json()["plan"])
        self.assertEqual(
            self.act("simulate", scenario="lost-response", revision=2).status_code, 200
        )
        self.assertEqual(self.row.observations.last().status, "verified")
        self.act("investigate", revision=3)
        self.assertEqual(self.client.get(self.path).json()["report"]["revision"], 3)

    @override_settings(DEMO=False)
    def test_sign_in(self):
        user = get_user_model().objects.create_user("agent", password="fixture-password")
        workspace = Workspace.objects.create(name="East", source="desk")
        Membership.objects.create(user=user, workspace=workspace, role="operator")
        self.assertEqual(self.client.get("/").status_code, 302)
        self.assertContains(self.client.get("/accounts/login/"), "Sign in")
        self.assertEqual(
            self.client.post(
                "/accounts/login/", {"username": "agent", "password": "fixture-password"}
            ).status_code,
            302,
        )
        self.assertEqual(self.client.get("/api/v1/outcomes").json()["workspace"], "East")
