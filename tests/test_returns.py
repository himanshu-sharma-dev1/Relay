import json
from datetime import timedelta
from unittest.mock import patch

from django.test import Client, override_settings
from django.utils import timezone

from apps.gateway.models import ClientReturn

from .test_studio_agents import ROOT, PersonalCase


@override_settings(
    RELAY_RETURN_READERS={"support": "example", "invoice": "example", "devops": "example"}
)
class ReturnTests(PersonalCase):
    def issue(self, target="invoice"):
        options = {}
        if target == "support":
            book = self.post(
                "knowledge",
                "add",
                title="Support",
                text="For duplicate payments, contact Billing with an invoice reference.",
            ).json()
            options = {"documents": [book["id"]], "tools": ["knowledge"]}
        agent = self.make_agent(
            **options,
            project=target if target != "support" else "assistant",
            name=target,
            fields=["team"] if target == "support" else [],
        )
        self.post("registry", "publish", revision=agent["id"])
        app = self.ws.client_apps.create(name=target, environment="test")
        r = self.post(
            "developer",
            "issue",
            kind="invoke",
            name=target,
            application=app.pk,
            revision=agent["id"],
            target=target,
        )
        self.assertEqual(r.status_code, 200, r.content[:170])
        return Client(HTTP_HOST="127.0.0.1", HTTP_AUTHORIZATION="Bearer " + r.json()["secret"])

    def sdk(self, client, op, status=200, **data):
        r = client.post(ROOT + "sdk/" + op, data, content_type="application/json")
        self.assertEqual(r.status_code, status, r.content[:140])
        return r.json()

    def setUp(self):
        super().setUp()
        self.text = "Invoice INV-1\nCurrency USD\nSubtotal 215.00\nTax 10.00\nTotal 225.00"
        self.source = {"id": "item-9", "version": 1, "text": self.text}
        self.body = {
            "request_id": "req-1",
            "record": {"id": "item-9", "version": 1},
            "text": self.text,
        }
        self.remote = {"source": self.source, "receipt": None}
        self.read = patch("apps.gateway.returns.read", return_value=self.remote).start()
        self.model = patch(
            "apps.projects.runtime.structured",
            return_value=(
                {
                    "invoice": "INV-1",
                    "subtotal": 21500,
                    "tax": 1000,
                    "total": 22500,
                    "currency": "USD",
                },
                {},
            ),
        ).start()
        self.addCleanup(patch.stopall)

    def test_pull_requires_review_and_separate_readback(self):
        client = self.issue()
        self.sdk(client, "invoke", 400, request_id="req-1", text=self.text)
        out = self.sdk(client, "invoke", **self.body)
        self.assertTrue(out["passed"])
        job = out["delivery"]
        self.assertEqual(job["state"], "review")
        self.assertEqual(self.sdk(client, "invoke", **self.body)["delivery"]["id"], job["id"])
        self.model.assert_called_once()
        key = {"request_id": "req-1"}
        self.assertIsNone(self.sdk(client, "pull", **key)["receipt"])
        preview = self.post("returns", "preview", id=job["id"]).json()
        self.assertEqual(
            self.post("returns", "approve", id=job["id"], signature="incorrect").status_code, 409
        )
        decision = self.post(
            "returns", "approve", id=job["id"], signature=preview["signature"]
        ).json()
        self.assertEqual(decision["state"], "approved")
        self.assertEqual(self.sdk(client, "verify", **key)["state"], "approved")
        data = self.sdk(client, "pull", **key)["receipt"]
        self.assertEqual(data["output"], out["output"])
        self.remote["receipt"] = {**data, "source_id": "wrong"}
        self.assertEqual(self.sdk(client, "verify", **key)["state"], "conflict")
        self.assertIsNone(self.sdk(client, "pull", **key)["receipt"])
        self.remote["receipt"] = data
        after = self.sdk(client, "verify", **key)
        self.assertEqual(after["state"], "verified")
        info = self.client.get(ROOT + "returns", {"id": job["id"]}).json()
        self.assertTrue(any(r["state"] == "conflict" for r in info["reads"]))
        events = self.client.get(ROOT + "activity", {"group": "returns", "q": "Verified"}).json()
        self.assertEqual(events["items"][0]["focus"], "return-" + str(job["id"]))
        self.assertNotIn(self.text, str(events))
        self.assertNotIn(data["decision"], str(events))
        self.assertEqual(self.sdk(client, "verify", **key)["state"], "verified")
        self.read.return_value = None
        self.assertEqual(self.sdk(client, "verify", **key)["state"], "unknown")
        self.remote["receipt"] = None
        self.read.return_value = self.remote
        missing = self.sdk(client, "pull", **key)
        self.assertIsNone(missing["receipt"])
        self.assertEqual(missing["state"], "conflict")
        other = self.issue("support")
        self.sdk(other, "pull", 404, **key)
        self.client.logout()
        self.assertEqual(self.client.get(ROOT + "returns").status_code, 403)

    def test_post_inspection_change_blocks_pull(self):
        client = self.issue()
        run = self.sdk(client, "invoke", **self.body)
        pk = run["delivery"]["id"]
        preview = self.post("returns", "preview", id=pk).json()
        self.source["version"] = 2
        self.assertEqual(
            self.post("returns", "approve", id=pk, signature=preview["signature"]).status_code, 409
        )
        self.assertIsNone(self.sdk(client, "pull", request_id="req-1")["receipt"])
        self.assertEqual(self.sdk(client, "verify", request_id="req-1")["state"], "stale")
        self.sdk(client, "invoke", 409, **{**self.body, "request_id": "new"})
        self.model.assert_called_once()

    def test_correct_extraction_with_bad_total_never_returns(self):
        client = self.issue()
        self.source["text"] = self.body["text"] = self.text.replace("225.00", "275.00")
        self.model.return_value[0]["total"] = 27500
        run = self.sdk(client, "invoke", **self.body)
        self.assertEqual(run["delivery"]["state"], "held")
        self.assertEqual(self.post("returns", "preview", id=run["delivery"]["id"]).status_code, 400)
        self.assertIsNone(self.sdk(client, "pull", request_id="req-1")["receipt"])

    def test_usd_ledger_holds_a_balanced_invoice_with_a_euro_subtotal(self):
        client = self.issue()
        self.source["text"] = self.body["text"] = self.text.replace("Subtotal ", "Subtotal EUR ")
        run = self.sdk(client, "invoke", **self.body)
        self.assertEqual(run["delivery"]["state"], "held")
        self.assertFalse(run["passed"])
        self.assertEqual(self.post("returns", "preview", id=run["delivery"]["id"]).status_code, 400)
        self.assertIsNone(self.sdk(client, "pull", request_id="req-1")["receipt"])

    def test_upgrade_rechecks_an_old_approval_before_first_collection(self):
        client = self.issue()
        self.source["text"] = self.body["text"] = self.text.replace("Subtotal ", "Subtotal EUR ")
        # Reproduce the previous release without using the current field verifier.
        old_result = (self.model.return_value[0], {"Printed amounts": True, "Currency": True})
        with patch("apps.projects.runtime.verify_output", return_value=old_result):
            run = self.sdk(client, "invoke", **self.body)
        self.assertEqual(run["delivery"]["state"], "review")
        row = ClientReturn.objects.get(pk=run["delivery"]["id"])
        row.state = "approved"
        row.decision = "earlier-approval"
        row.decided = timezone.now()
        row.expires = row.decided + timedelta(minutes=30)
        row.save()
        pending = self.sdk(client, "pull", request_id="req-1")
        self.assertEqual(pending["state"], "held")
        self.assertIsNone(pending["receipt"])
        row.refresh_from_db()
        self.assertTrue(row.request.run.report["passed"])
        self.assertEqual(row.decision, "earlier-approval")
        self.model.assert_called_once()

    def test_existing_receipt_is_an_observation_even_when_rules_change(self):
        client = self.issue()
        run = self.sdk(client, "invoke", **self.body)
        pk = run["delivery"]["id"]
        preview = self.post("returns", "preview", id=pk).json()
        self.post("returns", "approve", id=pk, signature=preview["signature"])
        self.remote["receipt"] = self.sdk(client, "pull", request_id="req-1")["receipt"]
        with patch("apps.gateway.returns.verify_invoice", return_value={"Currency": False}):
            result = self.sdk(client, "verify", request_id="req-1")
            self.assertEqual(result["state"], "verified")
            self.assertIsNone(self.sdk(client, "pull", request_id="req-1")["receipt"])
        self.model.assert_called_once()

    def test_grants_require_compatible_agents(self):
        app = self.ws.client_apps.create(name="Return app", environment="test")
        for target, project, tools in [
            ("support", "assistant", []),
            ("devops", "devops", ["orders"]),
        ]:
            agent = self.make_agent(name=target, project=project, tools=tools, fields=[])
            self.post("registry", "publish", revision=agent["id"])
            request = self.post(
                "developer",
                "issue",
                kind="invoke",
                name="Contradictory",
                application=app.pk,
                revision=agent["id"],
                target=target,
            )
            self.assertEqual(request.status_code, 400)
        self.assertEqual(self.ws.grants.count(), 0)

    def test_support_promises_are_blocked_even_with_a_citation(self):
        client = self.issue("support")
        self.source["text"] = self.body["text"] = "I was charged twice."
        self.model.return_value = (
            {"answer": "We will refund you today.", "team": "Billing", "citation": ""},
            {},
        )
        r = self.sdk(client, "invoke", **self.body)
        self.assertFalse(r["checks"]["No refund commitment"])
        self.assertEqual(r["delivery"]["state"], "held")

    def test_build_evidence_excludes_logs_and_withholds_unknown_steps(self):
        client = self.issue("devops")
        data = {"result": "failure", "jobs": []}
        self.source["text"] = self.body["text"] = json.dumps({**data, "logs": "do not send"})
        self.sdk(client, "invoke", 400, **self.body)
        self.model.assert_not_called()
        self.source["text"] = self.body["text"] = json.dumps(data)
        self.model.return_value = (
            {
                "result": "failure",
                "job": None,
                "step": None,
                "summary": "Evidence unavailable",
                "next_check": "Inspect failed jobs",
            },
            {},
        )
        run = self.sdk(client, "invoke", **self.body)
        self.assertEqual(run["delivery"]["state"], "held")
        self.assertEqual(self.model.call_args.args[2], data)
        from apps.projects.dimensions import capture
        from apps.projects.related import for_runs
        from apps.workspaces.personal import ACTOR

        record = self.ws.project_runs.get(pk=run["run_id"])
        item = capture(self.ws, ACTOR, record)["cases"][0]
        self.assertEqual(item["key"], f"client-{record.pk}")
        self.assertEqual(
            for_runs(self.ws, ACTOR, [record])[record.pk]["delivery"], run["delivery"]["id"]
        )

    def test_draft_experiment_reuses_the_original_and_never_publishes(self):
        client = self.issue()
        run = self.sdk(client, "invoke", **self.body)
        row = run["delivery"]
        args = {
            "id": row["id"],
            "prompt": "Extract all fields as supplied. Preserve arithmetic errors.",
        }
        p = self.post("return-trials", "preview", **args)
        self.assertEqual(p.status_code, 200)
        preview = p.json()
        self.assertEqual(preview["calls"], 1)
        self.assertEqual(
            self.post("return-trials", "start", **args, signature="wrong").status_code, 409
        )
        r = self.post("return-trials", "start", **args, signature=preview["signature"])
        self.assertEqual(r.status_code, 200)
        trial = r.json()
        self.assertEqual(trial["cells"][0]["run"]["id"], run["run_id"])
        self.assertTrue(trial["cells"][0]["reused"])
        self.model.assert_called_once()
        self.assertEqual(
            self.post("return-trials", "start", **args, signature=preview["signature"]).status_code,
            409,
        )
        self.model.return_value[0]["currency"] = "CAD"
        done = self.post("experiments", "advance", id=trial["id"], step=1).json()
        self.assertTrue(done["complete"])
        self.assertFalse(done["cells"][1]["run"]["checks"]["Supported currency"])
        self.assertEqual(self.model.call_count, 2)
        self.assertEqual(self.ws.custom_agents.get().published_id, run["agent"]["id"])
        self.assertEqual(
            self.sdk(client, "receipt", request_id="req-1")["delivery"]["state"], "review"
        )
        self.assertEqual(self.ws.evaluation_sets.count(), 1)

    def test_devops_trial_keeps_missing_evidence_blocked(self):
        client = self.issue("devops")
        self.source["text"] = self.body["text"] = json.dumps({"result": "failure", "jobs": []})
        self.model.return_value = (
            {
                "result": "failure",
                "job": None,
                "step": None,
                "summary": "Missing evidence",
                "next_check": "Read jobs",
            },
            {},
        )
        original = self.sdk(client, "invoke", **self.body)
        args = {"id": original["delivery"]["id"], "prompt": "Explain when step evidence is absent."}
        preview = self.post("return-trials", "preview", **args).json()
        self.assertFalse(preview["case"]["passed"])
        trial = self.post("return-trials", "start", **args, signature=preview["signature"]).json()
        done = self.post("experiments", "advance", id=trial["id"], step=1).json()
        self.assertEqual(done["matched"], 2)
        self.assertFalse(done["cells"][1]["run"]["passed"])
        self.assertEqual(self.model.call_args.args[2]["jobs"], [])
