import json
from unittest.mock import patch

from .test_studio_agents import ROOT, PersonalCase


class ObserveTest(PersonalCase):
    @patch("apps.projects.runtime.structured")
    def test_stream_and_review_in_one_scope(self, model):
        model.side_effect = [
            (
                {"category": "shipping", "citation": "shipping", "reply": "Order ID?"},
                {"prompt_tokens": 130, "completion_tokens": 16},
            ),
            ({"score": 4, "reason": "Grounded"}, {}),
        ]
        src = dict(project="support", text="What is the status of my shipment?", judge=True)
        snapshot = self.post("projects", "inspect", **src).json()
        resp = self.post("projects", "stream", signature=snapshot["signature"], **src)
        self.assertEqual(resp.status_code, 200)
        events = iter(resp.streaming_content)
        self.assertEqual(json.loads(next(events))["label"], "Retrieve policy")
        self.assertEqual(json.loads(next(events))["state"], "started")
        self.assertEqual(model.call_count, 0)
        end = [json.loads(e) for e in events]
        self.assertEqual(
            [e["label"] for e in end[:-1]], ["Generate", "Verify fields", "Judge", "Judge"]
        )
        result = end[-1]["run"]
        self.assertTrue(result["passed"])
        self.assertEqual(result["judge"]["score"], 4)
        self.assertEqual(result["trace"][1]["input"], 130)
        self.assertEqual(self.client.get(ROOT + "traces").json()["runs"][0]["id"], result["id"])
        note = self.post(
            "traces", "review", run=result["id"], rating="good", note="Clear and grounded."
        )
        self.assertEqual(note.status_code, 200)
        self.assertEqual(
            self.client.get(ROOT + "traces").json()["runs"][0]["review"]["note"],
            "Clear and grounded.",
        )
        self.assertEqual(
            self.post("traces", "review", run=result["id"], rating="published").status_code, 400
        )
        self.ws.project_runs.update(actor="elsewhere")
        self.assertFalse(self.client.get(ROOT + "traces").json()["runs"])
        self.assertEqual(
            self.post("traces", "review", run=result["id"], rating="good").status_code, 404
        )
