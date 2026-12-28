from unittest.mock import patch

from scripts.check_experiment import grade

from .test_studio_agents import ROOT, PersonalCase


class ExperimentTests(PersonalCase):
    def setup_matrix(self):
        a = self.make_agent()
        b = self.make_agent(agent=a["agent"], head=1, prompt="Preferred answer format")
        d = self.post(
            "datasets",
            "save",
            project="assistant",
            name="Routing",
            cases=[
                dict(text="Who handles refunds?", expect={"team": "Billing"}, contains="invoice")
            ],
        )
        self.assertEqual(d.status_code, 200, d.content)
        return dict(baseline=a["id"], candidate=b["id"], dataset=d.json()["id"])

    @patch("apps.projects.runtime.structured")
    def test_real_comparison_is_resumable_and_inspected(self, model):
        matrix = self.setup_matrix()
        preview = self.post("experiments", "preview", **matrix).json()
        self.assertEqual(preview["calls"], 2)
        self.assertEqual(self.post("experiments", "start", **matrix).status_code, 400)
        self.assertEqual(model.call_count, 0)
        run = self.post("experiments", "start", signature=preview["signature"], **matrix).json()
        slot = dict(id=run["id"], step=0)
        model.side_effect = [
            (
                {"answer": "Use invoice.", "citation": "", "team": t},
                {"prompt_tokens": 5, "completion_tokens": 4},
            )
            for t in ["Billing", "Dispatch"]
        ]
        first = self.post("experiments", "advance", **slot).json()
        self.assertFalse(first["complete"])
        self.assertTrue(first["cells"][0]["matched"])
        self.assertEqual(self.post("experiments", "advance", **slot).status_code, 409)
        result = self.post("experiments", "advance", id=run["id"], step=1).json()
        self.assertTrue(result["complete"])
        self.assertEqual(result["regressions"], 1)
        self.assertEqual(grade(result, min_match=0)["regression_rows"], [1])
        self.assertFalse(grade(result, min_match=0)["passed"])
        with self.assertRaises(ValueError):
            grade(first)
        self.assertFalse(result["cells"][1]["tests"]["Field · team"])
        self.assertTrue(result["cells"][1]["run"]["passed"])
        self.assertEqual(model.call_count, 2)
        self.assertEqual(
            self.client.get(ROOT + "experiments").json()["history"][0]["regressions"], 1
        )
        self.assertEqual(self.client.get(ROOT + "experiments?id=" + str(run["id"])).json(), result)
        self.assertEqual(self.ws.project_runs.count(), 2)

    def test_datasets_have_scoped_typed_rows(self):
        self.assertEqual(
            self.post("datasets", "save", name="Empty", project="invoice", cases=[]).status_code,
            400,
        )
        self.assertEqual(
            self.post(
                "datasets",
                "save",
                name="Invalid",
                project="invoice",
                cases=[{"text": "OK", "expect": {"field": [3]}}],
            ).status_code,
            400,
        )
        self.assertEqual(
            self.post(
                "datasets",
                "save",
                name="Invalid",
                project="assistant",
                cases=[{"key": "other-request"}],
            ).status_code,
            400,
        )
        payload = self.setup_matrix()
        self.assertEqual(
            self.post(
                "experiments", "preview", **{**payload, "candidate": payload["baseline"]}
            ).status_code,
            400,
        )
        self.assertEqual(
            self.post("experiments", "preview", **{**payload, "dataset": 999999}).status_code, 404
        )
