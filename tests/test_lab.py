from unittest.mock import patch

import httpx
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.ingestion.models import Enquiry
from apps.recovery.models import Plan


@override_settings(DEMO=True, RELAY_N8N_LAB=True)
class LabTests(TestCase):
    def setUp(self):
        self.client.post("/api/v1/demo/runs")
        self.create = "/api/v1/demo/handoff"

    def send(self, url, **data):
        return self.client.post(url, data, content_type="application/json")

    def prepare(self, post, get):
        def forward(url, json, **kwargs):
            self.assertEqual(url, "http://127.0.0.1:5679/webhook/relay-demo")
            self.assertTrue(Enquiry.objects.filter(external_id=json["enquiry_id"]).exists())
            self.job = dict(
                job_id="job-" + json["enquiry_id"],
                enquiry_id=json["enquiry_id"],
                branch=json["branch"],
                owner=json["owner"],
            )
            return httpx.Response(200, request=httpx.Request("POST", url))

        def observe(url, **kw):
            return httpx.Response(
                200,
                json={"as_of": timezone.now().isoformat(), "complete": True, "jobs": [self.job]},
                request=httpx.Request("GET", url),
            )

        post.side_effect = forward
        get.side_effect = observe
        result = self.send(self.create, scenario="unassigned")
        self.assertEqual(result.status_code, 201)
        self.path = "/api/v1/incidents/" + str(result.json()["id"])
        self.assertEqual(
            self.send(self.path + "/simulate", revision=1, scenario="reconnected").status_code, 403
        )
        self.assertEqual(self.send(self.path + "/preview", revision=1).status_code, 200)
        self.plan = Plan.objects.get()
        return dict(plan=self.plan.pk, revision=1, reason="Checked target")

    def test_gates(self):
        with self.settings(RELAY_N8N_LAB=False):
            self.assertEqual(self.send(self.create, scenario="success").status_code, 403)
        self.assertEqual(self.send(self.create, scenario="arbitrary").status_code, 400)

    @patch("httpx.Client.get")
    @patch("httpx.Client.post")
    def test_lost_response_after_commit(self, post, get):
        data = self.prepare(post, get)

        def assign(url, json, **kw):
            self.assertEqual(url, "http://127.0.0.1:8766/assign")
            self.job["owner"] = json["owner"]
            raise httpx.ReadTimeout("response lost")

        post.side_effect = assign
        self.assertEqual(self.send(self.path + "/approve", **data).status_code, 200)
        self.plan.refresh_from_db()
        self.assertEqual(self.plan.state, "verified")
        self.assertEqual(self.send(self.path + "/approve", **data).status_code, 409)
        self.assertEqual(post.call_count, 2)

    @patch("httpx.Client.get")
    @patch("httpx.Client.post")
    def test_changed_target_blocks_dispatch(self, post, get):
        data = self.prepare(post, get)
        self.job["owner"] = "Someone else"
        self.assertEqual(self.send(self.path + "/approve", **data).status_code, 409)
        self.assertEqual(post.call_count, 1)

    @patch("httpx.Client.get")
    @patch("httpx.Client.post")
    def test_interrupted_dispatch_requires_reconciliation(self, post, get):
        data = self.prepare(post, get)
        post.side_effect = RuntimeError("worker stopped")
        with self.assertRaises(RuntimeError):
            self.send(self.path + "/approve", **data)
        self.plan.refresh_from_db()
        self.assertEqual(self.plan.state, "dispatching")
        self.job["owner"] = self.plan.new_owner
        self.assertEqual(self.send(self.path + "/recheck", revision=1).status_code, 200)
        self.plan.refresh_from_db()
        self.assertEqual(self.plan.state, "verified")
        self.assertEqual(post.call_count, 2)
