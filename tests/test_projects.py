import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from apps.investigations.providers import Unavailable
from apps.projects.contracts import check_result, prepare
from apps.projects.runtime import metrics
from apps.workspaces.models import Membership, Workspace
from apps.workspaces.personal import ACTOR

URL = "/api/v1/projects"


@override_settings(
    DEMO=False,
    RELAY_PERSONAL=True,
    RELAY_ACTIONS_SOURCE="engineering",
    RELAY_GEMINI_KEY="test",
    RELAY_GEMINI_MODEL="gemini-3.5-flash-lite",
)
class Projects(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        conf = override_settings(BASE_DIR=self.root)
        conf.enable()
        self.addCleanup(conf.disable)
        self.ws = Workspace.objects.create(source="engineering", name="Lab")
        user = get_user_model().objects.create_user(ACTOR)
        self.member = Membership.objects.create(workspace=self.ws, user=user, role="manager")
        self.client.force_login(user)
        self.client.defaults["HTTP_HOST"] = "127.0.0.1"
        self.source = self.root / ".relay-personal" / "fielddesk" / "task.json"
        self.source.parent.mkdir(parents=True)
        self.source.write_text(json.dumps({"project": "support", "text": "I was charged twice"}))

    def post(self, op, **body):
        return self.client.post(
            URL,
            {"op": op, "project": "support", "key": "task", **body},
            content_type="application/json",
        )

    def test_owner_only(self):
        self.assertEqual(self.client.get(URL).status_code, 200)
        with override_settings(DEMO=True):
            self.assertEqual(self.client.get(URL).status_code, 403)
        self.assertEqual(self.client.get(URL, REMOTE_ADDR="10.0.0.1").status_code, 403)
        self.member.role = "viewer"
        self.member.save()
        self.assertEqual(self.client.get(URL).status_code, 403)
        self.assertEqual(self.post("inspect").status_code, 403)

    @patch("apps.projects.runtime.structured")
    def test_preview_and_delivery_binding(self, model):
        answer = {
            "category": "billing",
            "citation": "billing",
            "reply": "Please provide the invoice reference.",
        }
        model.return_value = (answer, {"prompt_tokens": 100, "completion_tokens": 10})
        self.assertEqual(self.post("run").status_code, 400)
        self.assertEqual(self.post("inspect", key="../task").status_code, 400)
        self.assertFalse(model.called)
        sig = self.post("inspect").json()["signature"]
        result = self.post("run", signature=sig).json()
        self.assertTrue(result["passed"])
        self.assertAlmostEqual(result["trace"][1]["usd"], 0.000055)
        self.assertNotIn("I was charged", str(self.client.get(URL).json()["history"]))
        self.assertEqual(self.post("return", id=result["id"]).status_code, 400)
        for _ in range(2):
            self.assertTrue(self.post("return", id=result["id"], confirmed=True).json()["verified"])
        self.assertEqual(
            json.loads(self.source.with_suffix(".result").read_text())["output"], answer
        )
        other = self.post("run", signature=sig).json()
        self.assertEqual(self.post("return", id=other["id"], confirmed=True).status_code, 409)
        self.source.write_text(json.dumps({"project": "support", "text": "Changed"}))
        self.assertEqual(self.post("run", signature=sig).status_code, 400)
        self.assertEqual(self.post("return", id=result["id"], confirmed=True).status_code, 409)

    @patch("apps.projects.runtime.structured")
    def test_judge_cannot_override_arithmetic(self, model):
        body = dict(
            project="invoice",
            key="",
            text="Invoice XY-2\nCurrency USD\nSubtotal 50\nTax 2\nTotal 88",
        )
        answer = dict(invoice="XY-2", currency="USD", subtotal=5000, tax=200, total=8800)
        model.side_effect = [(answer, {}), ({"score": 5, "reason": "Matches"}, {})]
        sig = self.post("inspect", **body).json()["signature"]
        result = self.post("run", signature=sig, judge=True, **body).json()
        self.assertFalse(result["passed"])
        self.assertTrue(result["checks"]["Printed amounts"])
        self.assertEqual(result["judge"]["score"], 5)
        self.assertFalse(result["checks"]["Subtotal + tax = total"])
        self.assertEqual(self.post("return", id=result["id"], confirmed=True).status_code, 400)

    @patch("apps.projects.runtime.structured", side_effect=Unavailable("Rate limited"))
    def test_no_fabricated_success(self, model):
        sig = self.post("inspect").json()["signature"]
        result = self.post("run", signature=sig, judge=True).json()
        self.assertFalse(result["passed"])
        self.assertEqual(result["trace"][-1]["error"], "Rate limited")
        self.assertEqual(model.call_count, 1)
        self.assertIsNone(metrics("other", {})["usd"])

    def test_policy_and_build_evidence(self):
        self.assertEqual(prepare("support", {"text": "new parcel"})["policy"]["id"], "shipping")
        self.assertEqual(prepare("support", {"text": "unknown"})["policy"]["id"], "general")
        context = {"result": "failure", "jobs": [{"number": 2, "failed_steps": [3]}]}
        output = dict(
            job=2, step=3, result="failure", summary="Job failed", next_check="Check logs"
        )
        self.assertTrue(all(check_result("devops", context, output).values()))
        output["step"] = 1
        self.assertFalse(all(check_result("devops", context, output).values()))
