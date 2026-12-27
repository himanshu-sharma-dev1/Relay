from django.test import Client, TestCase, override_settings

from apps.ingestion.models import Enquiry
from apps.workspaces.models import Workspace


@override_settings(DEMO=True, RELAY_LOCAL_IMPORT=True)
class Imports(TestCase):
    def upload(self, **changes):
        data = dict(
            asOf="2025-02-01T11:00:00Z",
            complete=True,
            source="enquiry_id,branch,submitted_at\nA,East,2025-02-01T10:00Z\nB,East,2025-02-01T10:59Z",
            crm="job_id,enquiry_id,branch,owner\n1,A,East,",
        )
        return self.client.post(
            "/api/v1/import", {**data, **changes}, content_type="application/json"
        )

    def test_historical_clock_session_and_discard(self):
        self.client.post("/api/v1/demo/runs")
        self.assertEqual(self.upload().status_code, 201)
        self.assertEqual(self.upload().status_code, 400)
        box = self.client.get("/api/v1/outcomes").json()
        self.assertEqual([r["status"] for r in box["rows"]], ["pending", "mismatch"])
        self.assertFalse(Enquiry.objects.filter(run="csv", next_check__isnull=False).exists())
        path = "/api/v1/incidents/" + str(box["rows"][1]["id"])
        other = Client()
        other.post("/api/v1/demo/runs")
        self.assertEqual(other.get(path).status_code, 404)
        self.assertFalse(self.client.get(path).json()["canFix"])
        for op in ("simulate", "assign", "preview", "recheck"):
            self.assertEqual(
                self.client.post(
                    path + "/" + op, {"revision": 1}, content_type="application/json"
                ).status_code,
                403,
            )
        self.client.post("/api/v1/import", {"discard": True}, content_type="application/json")
        self.assertFalse(Enquiry.objects.filter(run="csv").exists())
        self.assertEqual(self.client.get("/api/v1/outcomes").json()["role"], "demo")

    def test_invalid_inputs_roll_back(self):
        for bad in (
            dict(complete=False),
            dict(crm="extra"),
            dict(asOf="2025-02-01T10:32Z"),
            dict(asOf="2025-02-01"),
            dict(crm="job_id,enquiry_id,branch,owner\n1,X,West,Y"),
        ):
            self.assertEqual(self.upload(**bad).status_code, 400)
            self.assertFalse(Workspace.objects.exists())

    def test_off_by_default(self):
        with self.settings(RELAY_LOCAL_IMPORT=False):
            self.assertEqual(self.upload().status_code, 403)
        with self.settings(DEMO=False):
            self.assertEqual(self.upload().status_code, 403)
