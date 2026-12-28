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

    @patch("apps.projects.runtime.structured")
    def test_rescore_only_reuses_finished_evidence_for_identical_inputs(self, model):
        matrix = self.setup_matrix()
        sig = self.post("experiments", "preview", **matrix).json()["signature"]
        source = self.post("experiments", "start", signature=sig, **matrix).json()

        def labels(text):
            return self.post(
                "datasets",
                "save",
                project="assistant",
                name="New labels",
                cases=[{"text": text, "excludes": "INVOICE", "reference": "Returns"}],
            ).json()["id"]

        def rescore(pk):
            return self.post("experiments", "rescore", id=source["id"], dataset=pk)

        matching = labels("Who handles refunds?")
        self.assertEqual(rescore(matching).status_code, 400)
        model.return_value = ({"answer": "Use invoice.", "citation": "", "team": "Billing"}, {})
        for step in range(2):
            original = self.post("experiments", "advance", id=source["id"], step=step).json()
        self.assertEqual(original["matched"], 2)
        self.assertEqual(rescore(99999).status_code, 404)
        self.assertEqual(rescore(labels("Different input")).status_code, 400)
        self.assertEqual(rescore(matrix["dataset"]).status_code, 400)
        result = rescore(matching).json()
        self.assertEqual(result["rescored_from"], source["id"])
        self.assertTrue(result["complete"])
        self.assertEqual(result["matched"], 0)
        for a, b in zip(original["cells"], result["cells"], strict=True):
            self.assertEqual(a["run"], b["run"])
            self.assertFalse(b["tests"]["Forbidden phrase absent"])
            self.assertFalse(b["tests"]["Cited document"])
        self.assertEqual(model.call_count, 2)
        self.assertEqual(self.ws.project_runs.count(), 2)
        self.assertEqual(
            self.client.get(ROOT + "experiments?id=" + str(source["id"])).json(), original
        )

    def test_cited_document_is_selected_by_actual_reference(self):
        from types import SimpleNamespace

        from apps.projects.datasets import assess

        source = {
            "checks": {"Output contract": True},
            "output": {"answer": "Report damage", "citation": "D2.1"},
            "trace": [],
            "passed": True,
            "references": [
                {"title": "Returns", "ref": "D1.1"},
                {"title": "Shipping", "ref": "D2.1"},
            ],
        }
        case = dict(
            expect={}, passed=True, contains="damage", excludes="guarantee", reference="Returns"
        )
        run = SimpleNamespace(pk=2, report=source)
        self.assertFalse(assess(run, case)["matched"])
        case["reference"] = "Shipping"
        self.assertTrue(assess(run, case)["matched"])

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
