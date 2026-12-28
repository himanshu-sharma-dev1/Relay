import json
from copy import deepcopy
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.management import CommandError, call_command
from django.test import Client, TestCase, override_settings

from apps.ingestion.models import Enquiry
from apps.verification.scenarios import fixtures
from apps.workspaces.models import Membership, Workspace

URL = "/api/v1/studio"


def post(client, operation, **data):
    return client.post(URL, {"operation": operation, **data}, content_type="application/json")


class StudioTests(TestCase):
    def setUp(self):
        self.client.post("/api/v1/demo/runs")
        self.pack = {"schema_version": 1, "deadline_seconds": 300, "cases": fixtures()}
        self.case = deepcopy(self.pack["cases"][12])
        self.id = str(uuid4())

    def test_preview_and_variations_do_not_mutate(self):
        r = post(self.client, "preview", case=self.case).json()
        self.assertEqual(r["actual"], "mismatch")
        self.assertTrue(r["passed"])
        self.assertEqual(r["atDeadline"], "mismatch")
        self.assertEqual(r["beforeDeadline"], "pending")
        self.assertEqual(r["withStaleRead"], "unknown")
        self.assertEqual(r["withCorrectJob"], "verified")
        self.assertEqual(Enquiry.objects.count(), 15)

    def test_regression_and_cli_failures(self):
        self.assertEqual(post(self.client, "run", pack=self.pack).json()["passed"], 15)
        self.pack["cases"][0]["expected"] = "pending"
        results = post(self.client, "run", pack=self.pack).json()
        self.assertEqual(results["passed"], 14)
        self.assertFalse(results["results"][0]["passed"])
        with TemporaryDirectory() as folder:
            path = Path(folder) / "suite.json"
            path.write_text(json.dumps(self.pack))
            output = StringIO()
            with self.assertRaises(CommandError):
                call_command("replay", file=str(path), json=True, stdout=output)
            self.assertEqual(json.loads(output.getvalue())["passed"], 14)

    def test_reject_bad_suite(self):
        for change in (
            {"cases": []},
            {"schema_version": 2},
            {"deadline_seconds": 0},
            {"cases": [self.case, self.case]},
            {"cases": [{"bad": "data"}]},
            {"cases": [self.case] * 51},
        ):
            response = post(self.client, "run", pack={**self.pack, **change})
            self.assertEqual(response.status_code, 400)
            self.assertIn("detail", response.json())
        self.assertEqual(
            post(self.client, "preview", case={**self.case, "fresh": "False"}).status_code, 400
        )
        self.assertEqual(
            post(self.client, "save-case", case=self.case, token="bad").status_code, 400
        )

    def test_new_case_idempotent_and_eligible_for_recovery(self):
        payload = dict(case=self.case, token=self.id)
        saved = post(self.client, "save-case", **payload).json()
        again = post(self.client, "save-case", **payload).json()
        self.assertEqual(saved, again)
        self.assertEqual(Enquiry.objects.count(), 16)
        row = Enquiry.objects.get(pk=saved["id"])
        self.assertEqual(row.observations.get().status, "mismatch")
        self.assertTrue(self.client.get(f"/api/v1/incidents/{row.pk}").json()["canFix"])
        self.case["age_seconds"] = 20
        self.assertEqual(post(self.client, "save-case", **payload).status_code, 409)

    def test_private_suites_and_edit_collision(self):
        payload = {"pack": self.pack, "name": "Ownership"}
        result = post(self.client, "save-suite", **payload).json()
        self.assertEqual(result["version"], 1)
        self.assertEqual(len(self.client.get(URL).json()["saved"]), 1)
        self.assertEqual(post(self.client, "load", id=result["id"]).json()["pack"], self.pack)
        edit = {**payload, "id": result["id"], "version": result["version"]}
        self.assertEqual(post(self.client, "save-suite", **edit).json()["version"], 2)
        self.assertEqual(post(self.client, "save-suite", **edit).status_code, 409)
        other = Client()
        other.post("/api/v1/demo/runs")
        self.assertFalse(other.get(URL).json()["saved"])
        self.assertEqual(post(other, "load", id=result["id"]).status_code, 404)
        self.assertEqual(post(other, "save-suite", **edit).status_code, 409)

    @override_settings(DEMO=False)
    def test_live_readonly_and_role_guards(self):
        user = get_user_model().objects.create_user("observer")
        self.client.force_login(user)
        ws = Workspace.objects.create(source="test", name="Live")
        grant = Membership.objects.create(workspace=ws, user=user, role="viewer")
        self.assertEqual(post(self.client, "run", pack=self.pack).status_code, 200)
        self.assertEqual(post(self.client, "save-suite", pack=self.pack, name="X").status_code, 403)
        grant.role = "operator"
        grant.save()
        self.assertEqual(post(self.client, "save-suite", pack=self.pack, name="X").status_code, 200)
        self.assertEqual(
            post(self.client, "save-case", case=self.case, token=self.id).status_code, 403
        )
        self.assertFalse(ws.enquiry_set.exists())
