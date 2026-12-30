import json
import os
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.test import override_settings

from apps.connectors.crm import lookup
from apps.workspaces.models import Workspace

from .test_studio_agents import ROOT, PersonalCase


class DeskTests(PersonalCase):
    def setUp(self):
        super().setUp()
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.enterContext(patch("apps.projects.sources.folder", return_value=self.root))

    def capture(self):
        return self.client.post(
            ROOT + "studio",
            {"operation": "capture-fielddesk"},
            content_type="application/json",
        )

    def test_capture_is_private_and_requires_observations(self):
        self.assertEqual(self.capture().status_code, 400)
        with override_settings(RELAY_PERSONAL=False):
            self.assertEqual(self.capture().status_code, 403)

    @patch("apps.projects.runtime.structured")
    def test_web_round_trip_and_broken_receipt(self, model):
        body = {"project": "support", "text": "I was charged twice."}
        response = self.post("fielddesk", "submit", **body)
        self.assertEqual(response.status_code, 200)
        key = response.json()["id"]
        self.assertTrue((self.root / (key + ".json")).exists())
        self.assertEqual(self.client.get(ROOT + "fielddesk").json()["items"][0]["state"], "queued")
        handoff = self.ws.enquiry_set.get()
        self.assertEqual(handoff.external_id, "FD-" + key)
        self.assertEqual(handoff.observations.last().status, "pending")
        self.assertFalse(handoff.deliveries.exists())
        rev = self.make_agent(project="support", fields=[])
        model.return_value = (
            {
                "reply": "Please share the invoice reference.",
                "citation": "billing",
                "category": "billing",
            },
            {},
        )
        options = {"key": key, "project": "support", "revision": rev["id"]}
        sig = self.post("projects", "inspect", **options).json()["signature"]
        run = self.post("projects", "run", signature=sig, **options).json()
        self.assertEqual(self.client.get(ROOT + "fielddesk").json()["items"][0]["state"], "ready")

        def outcome():
            links = self.client.get(ROOT + "traces").json()["links"]
            return links[str(run["id"])]["destination"]["state"]

        self.assertEqual(outcome(), "review")
        self.assertEqual(handoff.deliveries.get().attempt, "success")
        self.assertEqual(handoff.observations.last().status, "pending")
        self.assertTrue(
            self.post("projects", "return", id=run["id"], confirmed=True).json()["verified"]
        )
        receipt = self.client.get(ROOT + "fielddesk?key=" + key).json()
        self.assertEqual(receipt["state"], "verified")
        self.assertEqual(receipt["receipt"]["output"], run["output"])
        self.assertEqual(outcome(), "verified")
        self.assertEqual(receipt["enquiry"], handoff.pk)
        proof = handoff.observations.last()
        self.assertEqual(proof.status, "verified")
        self.assertEqual(proof.jobs[0]["job_id"], "run-" + str(run["id"]))
        self.assertNotIn("invoice reference", json.dumps(proof.jobs))
        self.assertTrue(
            self.post("projects", "return", id=run["id"], confirmed=True).json()["verified"]
        )
        self.assertEqual(handoff.observations.count(), 3)
        sample = self.capture().json()
        self.assertEqual(sample["passed"], 1)
        (case,) = sample["pack"]["cases"]
        self.assertEqual(case["expected"], "verified")
        self.assertEqual(case["attempt"], "success")
        self.assertEqual(case["jobs"][0]["owner"], "reviewer")
        for private in (
            handoff.external_id,
            self.user.username,
            body["text"],
            proof.jobs[0]["job_id"],
        ):
            self.assertNotIn(private, json.dumps(sample))
        self.assertFalse(self.ws.suites.exists())
        clone = self.ws.project_runs.get(pk=run["id"])
        clone.pk = None
        clone.save()
        self.assertEqual(outcome(), "verified")
        links = self.client.get(ROOT + "traces").json()["links"]
        self.assertEqual(links[str(clone.pk)]["destination"]["state"], "different run")
        (self.root / (key + ".result")).write_text('{"run":true}')
        self.assertEqual(outcome(), "conflict")
        self.assertFalse(lookup(self.ws.source, handoff.external_id)["complete"])
        self.post("fielddesk", "sync")
        self.assertEqual(handoff.observations.last().status, "unknown")
        source = self.root / (key + ".json")
        source.write_text(json.dumps({**body, "text": "A new message."}))
        self.assertEqual(outcome(), "stale")
        source.unlink()
        self.assertEqual(outcome(), "unknown")
        source.write_text(json.dumps({**body, "text": "A new message."}))
        self.assertEqual(self.client.get(ROOT + "fielddesk?key=" + key).json()["state"], "conflict")

    @patch("apps.projects.runtime.structured")
    def test_fielddesk_rechecks_undelivered_legacy_invoices(self, model):
        text = "Invoice Z-2\nCurrency USD\nSubtotal EUR 99\nTax 1\nTotal 100"
        key = self.post("fielddesk", "submit", project="invoice", text=text).json()["id"]
        answer = {"invoice": "Z-2", "currency": "USD", "subtotal": 9900, "tax": 100, "total": 10000}
        model.return_value = (answer, {})
        opts = {"project": "invoice", "key": key}
        sig = self.post("projects", "inspect", **opts).json()["signature"]
        with patch(
            "apps.projects.runtime.verify_output", return_value=(answer, {"Currency": True})
        ):
            run = self.post("projects", "run", signature=sig, **opts).json()
        self.assertTrue(run["passed"])
        self.assertEqual(self.client.get(ROOT + "fielddesk?key=" + key).json()["state"], "blocked")
        decision = self.post("projects", "return", id=run["id"], confirmed=True)
        self.assertEqual(decision.status_code, 400)
        self.assertFalse((self.root / (key + ".result")).exists())
        model.assert_called_once()

    def test_cli_sync_readback_and_workspace_boundaries(self):
        path = self.root / "local.json"
        path.write_text(json.dumps({"project": "invoice", "text": "Invoice 5"}))
        ago = time.time() - 800
        os.utime(path, (ago, ago))
        self.assertEqual(self.post("fielddesk", "sync").json()["checked"], 1)
        item = self.ws.enquiry_set.get()
        self.assertEqual(item.observations.get().status, "missing")
        frozen = self.capture().json()
        self.assertEqual(frozen["passed"], 1)
        (case,) = frozen["pack"]["cases"]
        self.assertEqual((case["expected"], case["branch"]), ("missing", "invoice"))
        self.assertNotIn("FD-local", json.dumps(frozen))
        case["age_seconds"] = 299
        changed = self.client.post(
            ROOT + "studio",
            {"operation": "run", "pack": frozen["pack"]},
            content_type="application/json",
        ).json()
        self.assertEqual(changed["passed"], 0)
        self.assertEqual(changed["results"][0]["actual"], "pending")
        self.assertEqual(item.incident.owner, self.user.username)
        self.assertEqual(self.client.get(ROOT + "outcomes?status=mine").json()["total"], 1)
        self.assertEqual(self.client.get(ROOT + "plugins").json()["action"], "probe")
        self.assertEqual(
            self.client.post(
                ROOT + "plugins",
                {"operation": "probe", "id": item.pk},
                content_type="application/json",
            ).json()["items"][0]["records"],
            0,
        )
        self.post("fielddesk", "sync")
        self.assertEqual(item.observations.count(), 1)
        self.assertEqual(self.ws.rules.count(), 1)
        other = Workspace.objects.create(source="other")
        self.assertFalse(lookup(other.source, item.external_id)["complete"])
        with override_settings(RELAY_PERSONAL=False):
            self.assertFalse(lookup(self.ws.source, item.external_id)["complete"])
            self.assertEqual(self.post("fielddesk", "sync").status_code, 403)
        with override_settings(RELAY_CRM_URLS={"engineering": "https://crm.invalid"}):
            self.assertEqual(self.post("fielddesk", "sync").status_code, 400)
        path.write_text(json.dumps({"project": "invoice", "text": "Different request"}))
        self.post("fielddesk", "sync")
        self.assertEqual(item.observations.last().status, "unknown")
        self.assertFalse(item.observations.last().fresh)
        self.assertEqual(self.client.get(ROOT + "fielddesk?key=local").json()["state"], "conflict")
        self.assertEqual(
            self.post("projects", "inspect", project="invoice", key="local").status_code, 400
        )
        path.unlink()
        self.post("fielddesk", "sync")
        self.assertEqual(item.observations.last().issue, "unavailable")

    @patch("apps.console.plugins.httpx.Client.get")
    def test_private_catalog_checks_only_the_separate_local_lab(self, get):
        import httpx

        entries = {
            item["key"]: item for item in self.client.get(ROOT + "plugins").json()["entries"]
        }
        self.assertEqual(entries["n8n"]["action"], "local")
        self.assertEqual(entries["fielddesk"]["action"], "probe")
        self.assertIn("otel", entries)
        get.return_value = httpx.Response(200)
        response = self.client.post(
            ROOT + "plugins",
            {"operation": "local", "url": "https://unrelated.invalid"},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [call.args[0] for call in get.call_args_list],
            [
                "http://127.0.0.1:5679/healthz",
                "http://127.0.0.1:8766/health",
                "http://127.0.0.1:8765/health/",
            ],
        )
        with override_settings(RELAY_PERSONAL=False):
            self.assertEqual(
                self.client.post(
                    ROOT + "plugins", {"operation": "local"}, content_type="application/json"
                ).status_code,
                403,
            )
            self.assertEqual(get.call_count, 3)

    @patch("apps.projects.runtime.structured")
    def test_add_examples_once_and_make_independent_case_without_gemini(self, generate):
        (self.root / "sample-1.json").write_text('{"project":"support","text":"Keep this"}')
        added = self.post("fielddesk", "examples").json()
        self.assertEqual(added["added"], 3)
        self.assertEqual(self.post("fielddesk", "examples").json()["added"], 0)
        self.assertEqual(self.ws.enquiry_set.count(), 4)
        result = self.post("datasets", "capture", project="invoice", key="sample-4")
        self.assertEqual(result.status_code, 200)
        case = result.json()["cases"][0]
        self.assertEqual(case["expect"]["subtotal"], 21500)
        self.assertEqual(case["expect"]["total"], 27500)
        self.assertFalse(case["passed"])
        self.assertTrue(
            self.post("datasets", "capture", project="invoice", key="sample-3").json()["cases"][0][
                "passed"
            ]
        )
        case = self.post("datasets", "capture", project="support", key="sample-1").json()["cases"][
            0
        ]
        self.assertEqual(case["text"], "Keep this")
        self.assertEqual(case["expect"]["category"], "general")
        self.assertFalse(case["passed"])
        self.assertEqual(
            self.post("datasets", "capture", project="invoice", key="sample-1").status_code, 400
        )
        self.assertEqual(self.ws.evaluation_sets.count(), 0)
        self.assertEqual(self.ws.project_runs.count(), 0)
        self.assertFalse(generate.called)

    def test_submit_rejects_other_inputs(self):
        self.assertEqual(
            self.post("fielddesk", "submit", project="devops", text="x").status_code, 400
        )
        self.assertEqual(
            self.post("fielddesk", "submit", project="support", text="").status_code, 400
        )
        self.assertEqual(self.client.get(ROOT + "fielddesk?key=../x").status_code, 400)
