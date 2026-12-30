"""The recorded judge is historical. The application rechecks each saved output locally."""

from copy import deepcopy
from unittest.mock import patch

from django.test import SimpleTestCase, override_settings


class DemoEvidenceTests(SimpleTestCase):
    def test_offline_recheck_all_recorded_answers(self):
        from apps.projects.demo_evidence import replay

        with patch("httpx.Client.send", side_effect=AssertionError("No network")):
            invoice = replay("invoice")
            support = replay("support")
            devops = replay("devops")
            clients = replay("connect")
        self.assertEqual([len(x) for x in (invoice, support, devops, clients)], [2, 1, 3, 3])
        for result in invoice + support + devops + clients:
            self.assertTrue(result["matches_recording"])
        self.assertEqual(invoice[-1]["judge"]["score"], 5)
        self.assertFalse(invoice[-1]["passed"])
        self.assertFalse(invoice[-1]["checks"]["Subtotal + tax = total"])
        self.assertEqual(support[0]["output"]["category"], "billing")
        self.assertIsNone(devops[0]["judge"])
        self.assertTrue(devops[0]["passed"])
        self.assertIn("503", devops[0]["trace"][-1]["error"])
        self.assertEqual(devops[-1]["output"]["step"], 3)
        self.assertEqual(clients[0]["output"], clients[1]["output"])
        self.assertEqual([r["judge"]["score"] for r in clients[:2]], [4, 5])
        self.assertEqual(clients[0]["replays"], 1)
        self.assertIsNone(clients[-1]["replays"])

    def test_replay_recomputes_fields_instead_of_trusting_the_saved_verdict(self):
        from apps.projects.demo_evidence import evaluate, recordings

        name, record = deepcopy(recordings("invoice")[-1])
        record["output"]["total"] = 22500
        # Changing the copied number fixes the equation but loses the printed value.
        result = evaluate(name, record)
        self.assertTrue(result["checks"]["Subtotal + tax = total"])
        self.assertFalse(result["checks"]["Printed amounts"])
        self.assertFalse(result["passed"])
        self.assertFalse(result["matches_recording"])

    def test_only_known_examples_are_available_to_paired_practice(self):
        url = "/api/v1/examples/evidence/invoice"
        self.assertIn(self.client.get(url).status_code, (401, 403))
        with patch("apps.gateway.examples.owner"), override_settings(RELAY_EXAMPLES=False):
            self.assertEqual(self.client.get(url).status_code, 404)
        with patch("apps.gateway.examples.owner"), override_settings(RELAY_EXAMPLES=True):
            self.assertEqual(self.client.get(url).status_code, 200)
            self.assertEqual(self.client.get(url.replace("invoice", "unknown")).status_code, 404)
            self.assertEqual(self.client.post(url).status_code, 405)
            with patch("apps.gateway.examples.replay", side_effect=FileNotFoundError):
                self.assertEqual(self.client.get(url).status_code, 503)

    def test_invoice_challenge_access_and_missing_files(self):
        url = "/examples/invoice-review"
        self.assertIn(self.client.get(url).status_code, (401, 403))
        with patch("apps.gateway.examples.owner"), override_settings(RELAY_EXAMPLES=False):
            self.assertEqual(self.client.get(url).status_code, 404)
        with patch("apps.gateway.examples.owner"), override_settings(RELAY_EXAMPLES=True):
            self.assertEqual(self.client.post(url).status_code, 405)
            self.assertContains(self.client.get(url), "Try a timed review")
            with patch("apps.gateway.examples.render", side_effect=OSError):
                self.assertEqual(self.client.get(url).status_code, 503)
