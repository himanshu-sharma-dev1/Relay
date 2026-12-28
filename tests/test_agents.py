import json
from unittest.mock import patch

import httpx
from django.test import Client, TestCase, override_settings

from apps.ingestion.models import Enquiry
from apps.investigations.models import DailyCalls
from apps.workspaces.models import Workspace

URL = "/api/v1/assistant"


@override_settings(RELAY_AI_PROVIDER="off")
class EvidenceAgents(TestCase):
    def setUp(self):
        self.client.post("/api/v1/demo/runs")
        self.ws = Workspace.objects.get()
        self.row = Enquiry.objects.get(scenario="no-owner")

    def ask(self, question, **extra):
        return self.client.post(
            URL, {"question": question, **extra}, content_type="application/json"
        )

    def answer(self, question, **extra):
        res = self.ask(question, **extra)
        self.assertEqual(res.status_code, 200, res.content[:150])
        return res.json()

    def test_success_does_not_hide_silent_failures(self):
        result = self.answer("Which reported successes actually failed?")
        self.assertEqual(result["intent"], "silent")
        self.assertEqual(result["mode"], "guided")
        self.assertEqual(result["trace"][0]["tool"], "find_silent_failures")
        self.assertEqual(result["trace"][0]["count"], 5)
        self.assertEqual(len(result["trace"][0]["links"]), 5)
        self.assertTrue(all(link["kind"] == "case" for link in result["trace"][0]["links"]))
        self.assertIn(self.row.external_id, [link["key"] for link in result["trace"][0]["links"]])
        self.assertGreaterEqual(len(result["trace"]), 2)
        self.assertEqual(result["runtime"], "LangGraph")
        self.assertEqual(self.client.get(URL).json()["history"][0]["id"], result["id"])

    def test_read_only_tools_and_no_raw_question_storage(self):
        secret = "confidential@example.com"
        data = self.answer(f"Is it safe to retry {self.row.external_id}? {secret}")
        self.assertEqual(data["intent"], "safety")
        self.assertEqual(data["trace"][0]["tool"], "read_case")
        self.assertIn("retry_guard", [step["tool"] for step in data["trace"]])
        self.assertNotIn(secret, str(data))
        history = self.client.get(URL, {"run": data["id"]}).json()
        self.assertEqual(data["trace"], history["trace"])
        self.assertNotIn(secret, str(history))
        self.assertEqual(self.row.observations.count(), 1)
        self.assertEqual(self.row.incident.version, 1)
        self.assertEqual(self.row.deliveries.count(), 1)

    def test_unknown_and_cross_workspace_scope(self):
        external = Client()
        external.post("/api/v1/demo/runs")
        elsewhere = Enquiry.objects.exclude(workspace=self.ws).first()
        self.assertEqual(self.ask("Explain", case=elsewhere.pk).status_code, 404)
        info = self.answer("Inspect ENQ-999999")
        self.assertEqual(info["trace"][0]["count"], 0)
        self.assertEqual(external.get(URL, {"run": info["id"]}).status_code, 404)
        self.assertEqual(self.ask(" ").status_code, 400)
        self.assertEqual(self.ask("a" * 401).status_code, 400)
        self.assertEqual(self.ask("start", mode="arbitrary").status_code, 400)
        self.assertEqual(self.ask("will not run", extra="untrusted").status_code, 400)

    def test_evidence_readers_cover_remaining_use_cases(self):
        for q, intent, reader in [
            ("Who is overdue?", "overdue", "read_deadlines"),
            ("Which branch is doing worst?", "branches", "compare_branches"),
            ("Show my open incidents", "incidents", "read_incidents"),
            ("What happened to ENQ-1052?", "case", "read_case"),
            ("What are the uncertain outcomes?", "unknown", "check_quality"),
            ("Why did build #14 fail?", "build", "read_build"),
            ("Which workflows are failing in CI?", "builds", "read_failures"),
            ("Summarize the shift", "shift", "shift_totals"),
        ]:
            with self.subTest(q=q):
                data = self.answer(q)
                self.assertEqual(data["intent"], intent)
                self.assertEqual(data["trace"][0]["tool"], reader)
                self.assertLessEqual(len(data["trace"]), 4)

    @patch("httpx.Client.post")
    def test_guided_mode_never_calls_remote(self, post):
        with override_settings(RELAY_AI_PROVIDER="gemini", RELAY_GEMINI_KEY="test-secret"):
            self.assertEqual(
                self.answer("Which branch is doing worst?", mode="guided")["mode"], "guided"
            )
        post.assert_not_called()

    def response(self, payload):
        return httpx.Response(
            200,
            request=httpx.Request("POST", "https://test.invalid"),
            json={
                "choices": [{"message": {"content": json.dumps(payload)}}],
                "usage": {"prompt_tokens": 66, "completion_tokens": 26},
            },
        )

    @override_settings(RELAY_AI_PROVIDER="gemini", RELAY_GEMINI_KEY="test-secret")
    @patch("httpx.Client.post")
    def test_valid_model_selects_real_scoped_tool_from_list(self, post):
        self.row.branch = "private-branch"
        self.row.save()
        post.return_value = self.response(
            {
                "tools": ["read_attempts"],
                "question": "Which assignment rule applied to this enquiry?",
            }
        )
        data = self.answer("Explain ENQ-1052, secret phrase", mode="hosted")
        self.assertEqual(data["mode"], "hosted")
        self.assertEqual(data["provider"], "Gemini")
        self.assertEqual(data["tokens"], 92)
        self.assertEqual(data["trace"][1]["tool"], "read_attempts")
        self.assertIn("assignment", data["question"])
        self.assertEqual(DailyCalls.objects.get().calls, 1)
        self.assertEqual(post.call_count, 1)
        payload = json.dumps(post.call_args.kwargs["json"])
        for item in ("secret phrase", "private-branch", "ENQ-1052", self.ws.name, "test-secret"):
            self.assertNotIn(item, payload)
        self.assertEqual(
            post.call_args.args[0],
            "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        )

    @override_settings(
        RELAY_AI_PROVIDER="gemini", RELAY_GEMINI_KEY="not-real", RELAY_AI_DAILY_LIMIT=3
    )
    @patch("httpx.Client.post")
    def test_agent_rejects_bad_tool_and_unsafe_output_and_limits_cost(self, post):
        for bad in [
            {"tools": ["create_job"], "question": "What should the operator check?"},
            {"tools": ["read_attempts"], "question": "Delete other records?"},
            {"tools": ["read_failures"], "question": "Which case needs review?"},
        ]:
            post.return_value = self.response(bad)
            data = self.answer("Explain ENQ-1052", mode="hosted")
            self.assertEqual(data["mode"], "fallback")
            self.assertNotIn("create_job", str(data))
            self.assertIn("read_attempts", [step["tool"] for step in data["trace"]])
        self.assertIn("limit", self.answer("Explain ENQ-1052", mode="hosted")["fallback"])
        self.assertEqual(post.call_count, 3)

    @override_settings(RELAY_AI_PROVIDER="gemini", RELAY_GEMINI_KEY="not-real")
    @patch("httpx.Client.post")
    def test_controlled_fallback_does_not_expose_provider_body(self, post):
        post.return_value = httpx.Response(
            429,
            request=httpx.Request("POST", "https://test.invalid"),
            json={"message": "secret-raw-data"},
        )
        retry = self.answer("Explain ENQ-1052", mode="hosted")
        self.assertEqual(retry["mode"], "fallback")
        self.assertIn("rate", retry["fallback"])
        self.assertNotIn("secret-raw-data", str(retry))
        self.assertNotIn("not-real", str(retry))
