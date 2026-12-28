from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.ingestion.models import Enquiry
from apps.workspaces.models import Membership, Workspace


class InboxTests(TestCase):
    def setUp(self):
        self.client.post("/api/v1/demo/runs")
        self.workspace = Workspace.objects.get()
        self.path = "/api/v1/outcomes"

    def test_filters_paging_and_search(self):
        all_rows = self.client.get(self.path).json()
        self.assertEqual(all_rows["counts"]["review"], 6)
        first = self.client.get(self.path, {"limit": 4}).json()
        second = self.client.get(self.path, {"limit": 4, "before": first["next"]}).json()
        self.assertEqual(first["total"], 15)
        self.assertEqual(first["rows"] + second["rows"], all_rows["rows"][:8])
        self.assertEqual(len(self.client.get(self.path, {"status": "review"}).json()["rows"]), 6)
        self.assertEqual(
            self.client.get(self.path, {"status": "missing", "q": "timeout"}).json()["rows"], []
        )
        self.assertEqual(
            self.client.get(self.path, {"q": "timeout"}).json()["rows"][0]["status"], "verified"
        )
        self.assertEqual(self.client.get(self.path, {"branch": "unknown"}).json()["total"], 0)
        self.assertEqual(self.client.get(self.path, {"period": "month"}).status_code, 400)
        self.assertEqual(self.client.get(self.path, {"limit": "200000"}).status_code, 400)

    def test_keep_selected_case_outside_page_without_bypassing_filters(self):
        last = self.client.get(self.path).json()["rows"][-1]
        args = {"limit": 2, "pin": last["id"]}
        result = self.client.get(self.path, args).json()
        self.assertEqual(result["pinned"], last)
        self.assertEqual(len(result["rows"]), 2)
        self.assertEqual(result["total"], 15)
        args["branch"] = "inactive"
        self.assertIsNone(self.client.get(self.path, args).json()["pinned"])
        self.client.post("/api/v1/demo/runs")
        args.pop("branch")
        self.assertIsNone(self.client.get(self.path, args).json()["pinned"])

    def test_assignment_notes_and_revision_binding(self):
        row = self.workspace.enquiry_set.get(scenario="no-owner")

        def act(action, revision=1, **extra):
            return self.client.post(
                f"/api/v1/incidents/{row.id}/{action}",
                {"revision": revision, **extra},
                content_type="application/json",
            )

        self.assertEqual(act("assign").status_code, 200)
        self.assertEqual(
            self.client.get(self.path, {"status": "mine"}).json()["rows"][0]["id"], row.pk
        )
        self.assertEqual(act("note", text="Checking dispatch").status_code, 200)
        self.assertTrue(row.activity.filter(action__contains="Checking dispatch").exists())
        self.assertEqual(act("note", text="   ").status_code, 400)
        self.assertEqual(act("note", revision=0, text="late").status_code, 409)
        self.assertEqual(act("release").status_code, 200)
        self.assertFalse(self.client.get(self.path, {"status": "mine"}).json()["rows"])

    def test_connection_scope_and_totals(self):
        data = self.client.get("/api/v1/workspace").json()
        self.assertEqual(data["connection"], "Simulator")
        self.assertEqual(data["enquiries"], 15)
        self.assertEqual(sum(i["total"] for i in data["branches"]), 15)
        self.assertNotIn(self.workspace.source, str(data))
        self.assertEqual(data["review"], 6)


@override_settings(
    DEMO=False,
    RELAY_SOURCE_KEYS={"office": "secret"},
    RELAY_CRM_URLS={"office": "https://crm.invalid"},
)
class LiveTests(TestCase):
    def setUp(self):
        user = get_user_model().objects.create_user("agent")
        self.client.force_login(user)
        self.ws = Workspace.objects.create(name="Office", source="office")
        self.member = Membership.objects.create(user=user, workspace=self.ws, role="operator")
        self.row = self.ws.enquiry_set.create(
            external_id="C1", branch="east", submitted_at=timezone.now() - timedelta(hours=1)
        )
        self.path = f"/api/v1/incidents/{self.row.id}"

    @patch("apps.connectors.tasks.lookup")
    def test_recheck_and_viewer(self, read):
        read.return_value = {"jobs": [], "complete": True, "fresh": True}

        def check(revision):
            return self.client.post(
                self.path + "/recheck", {"revision": revision}, content_type="application/json"
            )

        self.assertEqual(check(0).status_code, 200)
        self.assertEqual(self.row.observations.get().status, "missing")
        self.assertEqual(check(0).status_code, 409)
        self.member.role = "viewer"
        self.member.save()
        self.assertEqual(check(1).status_code, 403)
        read.assert_called_once()
        self.assertNotIn("secret", str(self.client.get("/api/v1/workspace").json()))

    def test_isolation(self):
        other = Workspace.objects.create(source="other", name="Not shared")
        Enquiry.objects.create(
            workspace=other, branch="west", external_id="C2", submitted_at=timezone.now()
        )
        self.assertEqual(self.client.get("/api/v1/workspace").json()["enquiries"], 1)
        self.assertEqual(self.client.get("/api/v1/outcomes").json()["counts"]["pending"], 1)
