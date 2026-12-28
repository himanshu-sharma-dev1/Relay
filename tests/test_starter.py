from unittest.mock import patch

from django.test import override_settings

from .test_studio_agents import ROOT, PersonalCase


class StarterTests(PersonalCase):
    @patch("apps.projects.runtime.structured")
    def test_try_sample_from_an_empty_account_without_invoking_a_model(self, model):
        result = self.post("starter", "install")
        self.assertEqual(result.status_code, 200)
        revision = result.json()["revision"]
        self.assertEqual(self.ws.custom_agents.count(), 2)
        self.assertFalse(self.ws.custom_agents.filter(published__isnull=False).exists())
        agent = self.ws.custom_agents.get(name="Fielddesk copilot")
        baseline, candidate = agent.versions.order_by("version")
        self.assertEqual(revision, candidate.id)
        ds = self.ws.evaluation_sets.get()
        self.assertEqual(len(ds.cases), 2)
        self.assertEqual(ds.cases[1]["expect"], {"team": "Billing"})
        prompt = ds.cases[0]["text"]
        preview = self.post("dialogues", "preview", revision=revision, text=prompt).json()
        self.assertIn("five days", preview["data"]["references"][0]["text"])
        matrix = self.post(
            "experiments", "preview", dataset=ds.id, baseline=baseline.id, candidate=revision
        )
        self.assertEqual(matrix.json()["calls"], 4)
        flow = self.ws.agent_pipelines.get()
        self.assertTrue(flow.steps[0]["review"])
        self.assertEqual(
            self.post("pipelines", "inspect", pipeline=flow.id, text=prompt).json()["calls"], 2
        )
        self.assertFalse(model.called)
        self.assertFalse(self.ws.project_runs.exists())
        self.assertEqual(self.post("starter", "install").status_code, 409)
        self.assertEqual(self.ws.reference_docs.count(), 1)

    def test_personal_and_explicit_only(self):
        with override_settings(DEMO=True):
            self.assertEqual(self.post("starter", "install").status_code, 403)
        self.assertEqual(self.client.get(ROOT + "starter").status_code, 405)
        self.assertEqual(self.post("starter", "run").status_code, 400)
        self.make_agent()
        self.assertEqual(self.post("starter", "install").status_code, 409)
        self.assertFalse(self.ws.reference_docs.exists())
        self.assertEqual(self.ws.custom_agents.count(), 1)
