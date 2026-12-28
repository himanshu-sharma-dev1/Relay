import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from .test_studio_agents import ROOT, PersonalCase


class DeskTests(PersonalCase):
    def setUp(self):
        super().setUp()
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.enterContext(patch("apps.projects.sources.folder", return_value=self.root))

    @patch("apps.projects.runtime.structured")
    def test_web_round_trip_and_broken_receipt(self, model):
        body = {"project": "support", "text": "I was charged twice."}
        response = self.post("fielddesk", "submit", **body)
        self.assertEqual(response.status_code, 200)
        key = response.json()["id"]
        self.assertTrue((self.root / (key + ".json")).exists())
        self.assertEqual(self.client.get(ROOT + "fielddesk").json()["items"][0]["state"], "queued")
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
        self.assertTrue(
            self.post("projects", "return", id=run["id"], confirmed=True).json()["verified"]
        )
        receipt = self.client.get(ROOT + "fielddesk?key=" + key).json()
        self.assertEqual(receipt["state"], "verified")
        self.assertEqual(receipt["receipt"]["output"], run["output"])
        source = self.root / (key + ".json")
        source.write_text(json.dumps({**body, "text": "A new message."}))
        self.assertEqual(self.client.get(ROOT + "fielddesk?key=" + key).json()["state"], "conflict")

    def test_submit_rejects_other_inputs(self):
        self.assertEqual(
            self.post("fielddesk", "submit", project="devops", text="x").status_code, 400
        )
        self.assertEqual(
            self.post("fielddesk", "submit", project="support", text="").status_code, 400
        )
        self.assertEqual(self.client.get(ROOT + "fielddesk?key=../x").status_code, 400)
