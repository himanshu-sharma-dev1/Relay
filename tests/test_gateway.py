from unittest.mock import patch

from django.test import Client, override_settings

from .test_studio_agents import ROOT, PersonalCase


class GatewayTests(PersonalCase):
    def issue(self, **options):
        response = self.post("developer", "issue", name="Local app", **options)
        self.assertEqual(response.status_code, 200, response.content[:100])
        secret = response.json()["secret"]
        client = Client(
            enforce_csrf_checks=True, HTTP_HOST="127.0.0.1", HTTP_AUTHORIZATION="Bearer " + secret
        )
        listing = self.client.get(ROOT + "developer").json()
        self.assertNotIn(secret, str(listing))
        return client, response.json()["id"]

    def sdk(self, client, route, **payload):
        return client.post(ROOT + "sdk/" + route, payload, content_type="application/json")

    @patch("apps.projects.runtime.structured")
    def test_invocation_receipt_replay_and_grants(self, model):
        rev = self.make_agent()
        self.assertEqual(
            self.post(
                "developer", "issue", kind="invoke", name="a", revision=rev["id"]
            ).status_code,
            400,
        )
        self.post("registry", "publish", revision=rev["id"])
        client, identifier = self.issue(kind="invoke", revision=rev["id"])
        model.return_value = (
            {"answer": "Hello", "team": "Support", "citation": ""},
            {"prompt_tokens": 20, "completion_tokens": 5},
        )
        body = {"request_id": "case-1", "text": "Hello"}
        response = self.sdk(client, "invoke", **body)
        self.assertEqual(response.status_code, 200, response.content)
        result = response.json()
        self.assertTrue(result["passed"])
        self.assertEqual(result["output"]["team"], "Support")
        self.assertNotIn("prompt", result)
        self.assertNotIn("references", result)
        self.assertEqual(self.sdk(client, "invoke", **body).json(), result)
        self.assertEqual(self.sdk(client, "receipt", request_id="case-1").json(), result)
        self.assertEqual(self.sdk(client, "invoke", **{**body, "text": "new"}).status_code, 409)
        self.assertEqual(model.call_count, 1)
        summary = self.client.get(ROOT + "developer").json()["requests"][0]
        self.assertEqual(summary["request_id"], "case-1")
        self.assertEqual(summary["run"], result["run_id"])
        self.assertEqual(summary["replays"], 1)
        self.assertEqual(summary["reads"], 1)
        self.assertTrue(summary["read_at"])
        self.assertTrue(summary["passed"])
        self.assertNotIn("Hello", str(summary))
        self.assertNotIn("fingerprint", summary)
        viewed = self.client.get(ROOT + "traces?focus=" + str(result["run_id"])).json()
        self.assertEqual(viewed["focused"]["id"], result["run_id"])
        linked = viewed["links"][str(result["run_id"])]["invocation"]
        self.assertEqual(linked, summary["id"])
        evidence = self.client.get(ROOT + "workspace?evidence=1").json()["evidence"]
        self.assertEqual(evidence["keys"], {"invoke": 1, "ingest": 0, "check": 0})
        self.assertEqual(evidence["requests"]["total"], 1)
        self.assertEqual(evidence["runs"]["total"], 1)
        self.assertNotIn("Hello", str(evidence))
        self.assertNotIn("secret", str(evidence))
        self.assertEqual(
            self.client.get(ROOT + "developer", {"invocation": linked}).json()["requests"],
            [summary],
        )
        self.assertEqual(
            self.client.get(ROOT + "developer", {"invocation": "invalid"}).status_code, 400
        )
        self.assertEqual(
            self.client.get(ROOT + "developer", {"invocation": 999999}).status_code, 404
        )
        self.assertEqual(self.client.get(ROOT + "workspace-home").json()["totals"]["clients"], 1)
        self.assertEqual(self.client.get(ROOT + "traces?focus=999999").status_code, 404)
        self.assertEqual(self.client.get(ROOT + "traces?focus=no").status_code, 400)
        self.assertEqual(self.sdk(client, "traces").status_code, 403)
        self.assertEqual(self.sdk(self.client, "invoke", **body).status_code, 403)
        self.post("registry", "unpublish", revision=rev["id"])
        self.assertEqual(self.client.get(ROOT + "workspace-home").json()["totals"]["clients"], 0)
        self.assertEqual(self.sdk(client, "invoke", **body).status_code, 403)
        self.assertEqual(self.post("developer", "revoke", id=identifier).status_code, 200)
        self.assertEqual(self.sdk(client, "status").status_code, 403)

    def test_connected_access_ledger_has_usage_and_revocation_without_secrets(self):
        client, identifier = self.issue(kind="ingest")
        body = {
            "trace_id": "e1",
            "name": "Private trace name",
            "ms": 1,
            "spans": [{"name": "Read invoice", "kind": "tool", "ms": 1, "start": 0}],
        }
        self.sdk(client, "traces", **body)
        access = self.client.get(ROOT + "developer").json()["clients"][0]
        self.assertEqual(access["records"], 1)
        self.assertEqual(self.post("developer", "revoke", id=identifier).status_code, 200)
        result = self.client.get(ROOT + "activity?group=access").json()
        self.assertEqual(result["total"], 2)
        self.assertIn("Revoked", result["items"][0]["action"])
        self.assertNotIn("secret", str(result))
        self.assertNotIn("digest", str(result))
        self.assertNotIn("Private trace name", str(result))
        self.assertEqual(
            self.client.get(ROOT + "activity?group=access&q=issued").json()["total"], 1
        )
        self.assertEqual(self.client.get(ROOT + "activity?group=runs").json()["total"], 0)
        self.assertEqual(self.client.get(ROOT + "activity?group=wrong").status_code, 400)

    def test_trace_scope_and_shape(self):
        client, i = self.issue(kind="ingest")
        body = {
            "trace_id": "e1",
            "name": "Invoice pipeline",
            "ms": 5.5,
            "spans": [
                {"name": "Read invoice", "kind": "tool", "ms": 1, "start": 0},
                {
                    "name": "Extract",
                    "kind": "model",
                    "start": 2,
                    "ms": 3,
                    "input": 10,
                    "output": 5,
                    "model": "gemini-3.5-flash-lite",
                },
            ],
        }
        for _ in range(2):
            self.assertEqual(self.sdk(client, "traces", **body).status_code, 200)
        self.assertEqual(
            self.sdk(client, "traces", **{**body, "name": "Different"}).status_code, 409
        )
        self.assertEqual(
            self.sdk(client, "traces", **{**body, "prompt": "secret"}).status_code, 400
        )
        self.assertEqual(self.sdk(client, "invoke", request_id="x", text="x").status_code, 403)
        data = self.client.get(ROOT + "developer").json()
        self.assertEqual(len(data["traces"]), 1)
        self.assertEqual(data["traces"][0]["spans"][1]["input"], 10)
        self.assertEqual(data["traces"][0]["spans"][1]["usd"], 0.0000155)
        self.assertEqual(self.sdk(client, "status").json()["kind"], "ingest")
        with override_settings(DEMO=True):
            self.assertEqual(self.sdk(client, "status").status_code, 403)
        self.post("developer", "revoke", id=i)
        self.assertEqual(self.sdk(client, "status").status_code, 403)
