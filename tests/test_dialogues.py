from unittest.mock import patch

from .test_studio_agents import ROOT, PersonalCase


class DialogueTests(PersonalCase):
    def talk(self, **body):
        preview = self.post("dialogues", "preview", **body).json()
        return self.post("dialogues", "send", **body, signature=preview["signature"]).json()

    @patch("apps.projects.runtime.structured")
    def test_bounded_history_and_stale_replay(self, model):
        rev = self.make_agent()
        data = {"revision": rev["id"], "text": "Where is my invoice?"}
        self.assertEqual(self.post("dialogues", "send", **data).status_code, 400)
        self.assertFalse(model.called)
        model.return_value = (
            {"answer": "Open the billing tab.", "team": "Billing", "citation": ""},
            {},
        )
        first = self.talk(**data)
        thread = first["id"]
        body = {"thread": thread, "text": "What about last month?"}
        preview = self.post("dialogues", "preview", **body).json()
        self.assertEqual(preview["data"]["history"][0]["answer"], "Open the billing tab.")
        self.assertNotIn(
            "history", self.post("dialogues", "preview", **body, memory=0).json()["data"]
        )
        second = self.talk(**body)
        self.assertEqual(len(second["turns"]), 2)
        self.assertEqual(
            self.post("dialogues", "send", **body, signature=preview["signature"]).status_code, 400
        )
        self.assertEqual(model.call_count, 2)
        self.assertEqual(self.client.get(ROOT + "dialogues?id=" + str(thread)).json(), second)
        self.post("dialogues", "archive", thread=thread)
        self.assertEqual(self.post("dialogues", "preview", **body).status_code, 400)
        self.assertTrue(self.client.get(ROOT + "dialogues").json()["threads"][0]["archived"])
        self.post("dialogues", "restore", thread=thread)
        self.assertEqual(self.post("dialogues", "preview", **body).status_code, 200)
        self.assertEqual(
            self.post("dialogues", "preview", thread=99999, text="who?").status_code, 404
        )

    @patch("apps.projects.runtime.structured")
    def test_failed_outputs_are_excluded_from_context(self, model):
        model.return_value = (
            {"answer": "Wrong citation.", "team": "Support", "citation": "unverified"},
            {},
        )
        rev = self.make_agent()
        first = self.talk(revision=rev["id"], text="Help")
        self.assertFalse(first["turns"][0]["run"]["passed"])
        result = self.post("dialogues", "preview", thread=first["id"], text="Who?").json()["data"]
        self.assertFalse(result.get("history"))
        self.assertEqual(
            self.post(
                "dialogues", "preview", thread=first["id"], memory=99, text="Who?"
            ).status_code,
            400,
        )
