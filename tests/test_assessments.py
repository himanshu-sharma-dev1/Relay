from unittest.mock import patch

from .test_studio_agents import ROOT, PersonalCase


class AssessmentTests(PersonalCase):
    def setUp(self):
        super().setUp()
        self.v1 = self.make_agent()
        self.v2 = self.make_agent(prompt="Explain return policy.", agent=self.v1["agent"], head=1)

    def run_input(self, rev=None, text="Where is my order?", remember=True):
        body = {
            "project": "assistant",
            "revision": (rev or self.v1)["id"],
            "text": text,
            "remember": remember,
        }
        preview = self.post("projects", "inspect", **body).json()
        with patch(
            "apps.projects.runtime.structured",
            return_value=(
                {"answer": "Check with your carrier.", "team": "Dispatch", "citation": ""},
                {"prompt_tokens": 50, "completion_tokens": 6},
            ),
        ):
            return self.post("projects", "run", **body, signature=preview["signature"]).json()["id"]

    def test_independent_trace_capture_and_snapshot(self):
        run = self.run_input()
        seed = self.post("datasets", "trace", run=run).json()
        case = seed["cases"][0]
        self.assertEqual(case["source_run"], run)
        self.assertEqual(case["text"], "Where is my order?")
        self.assertEqual(case["expect"], {})
        self.assertNotIn("carrier", str(seed))
        case["expect"] = {"team": "Customer care"}
        case["max_ms"] = 10
        self.assertEqual(self.post("datasets", "save", **seed).status_code, 200)
        case["text"] = "Altered"
        self.assertEqual(self.post("datasets", "save", **seed).status_code, 400)
        self.assertEqual(
            self.post("datasets", "trace", run=self.run_input(remember=False)).status_code, 400
        )
        one = self.post("assessments", "save", run=run).json()
        self.assertEqual(one["mode"], "rules")
        self.assertEqual(one["dimensions"]["Contract"]["status"], "pass")
        self.assertEqual(one["dimensions"]["Human review"]["status"], "unknown")
        self.post("traces", "review", run=run, rating="flagged", note="Needs work")
        saved = self.client.get(ROOT + "assessments", {"run": run}).json()
        self.assertEqual(saved["dimensions"]["Human review"]["status"], "fail")
        self.assertEqual(saved["history"][0]["dimensions"]["Human review"]["status"], "unknown")

    @patch("apps.projects.assessments.structured")
    def test_advisory_judge_validates_citations_and_records_usage(self, model):
        run = self.run_input()
        args = {"run": run, "model": "gemini-3.5-flash-lite"}
        original = self.ws.project_runs.get(pk=run).report
        preview = self.post("assessments", "preview", **args).json()
        self.assertEqual(
            self.post("assessments", "judge", signature="bad", **args).status_code, 400
        )
        self.assertFalse(model.called)
        model.return_value = (
            {
                "grounding": 4,
                "relevance": 3,
                "completeness": 2,
                "reason": "Carrier not specified.",
                "references": [],
                "unsupported": ["carrier"],
            },
            {"prompt_tokens": 43, "completion_tokens": 26},
        )
        result = self.post("assessments", "judge", signature=preview["signature"], **args).json()
        self.assertEqual(result["scores"]["relevance"], 3)
        self.assertEqual(result["usage"]["input"], 43)
        model.return_value[0]["references"] = ["D999.1"]
        malformed = self.post("assessments", "judge", signature=preview["signature"], **args).json()
        self.assertEqual(malformed["status"], "malformed")
        self.post("traces", "review", run=run, rating="good")
        quality = self.client.get(ROOT + "traces", {"lens": "quality"}).json()
        self.assertEqual(quality["agreement"], {"compared": 1, "agree": 0, "misses": [run]})
        self.assertEqual(quality["calls"][0]["input"], 86)
        self.assertEqual(quality["calls"][0]["unavailable"], 1)
        self.assertEqual(self.ws.project_runs.get(pk=run).report, original)
        self.assertEqual(self.ws.project_runs.count(), 1)

    @patch("apps.projects.assessments.structured")
    def test_blind_pair_requires_matched_inputs_and_permits_ties(self, model):
        run = self.run_input()
        other = self.run_input(self.v2)
        wrong = self.run_input(self.v2, text="Other request")
        args = {"run": run, "other": other, "model": "gemini-3.5-flash-lite"}
        self.assertEqual(
            self.post("assessments", "preview", **{**args, "other": wrong}).status_code, 400
        )
        preview = self.post("assessments", "preview", **args).json()
        model.return_value = ({"choice": "tie", "reason": "Same evidence."}, {})
        result = self.post("assessments", "judge", **args, signature=preview["signature"]).json()
        self.assertEqual(result["scores"]["choice"], "tie")
        self.assertNotIn("Runbook helper", str(model.call_args.args[2]))
        self.assertNotIn("version", str(model.call_args.args[2]))
