"""End-to-end contracts for the private agent and reference library."""

from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from apps.workspaces.models import Membership, Workspace
from apps.workspaces.personal import ACTOR

ROOT = "/api/v1/"


@override_settings(
    RELAY_PERSONAL=True, DEMO=False, RELAY_ACTIONS_SOURCE="engineering", RELAY_GEMINI_KEY="fixture"
)
class PersonalCase(TestCase):
    def setUp(self):
        self.ws = Workspace.objects.create(source="engineering", name="Engineering")
        self.user = get_user_model().objects.create_user(ACTOR)
        Membership.objects.create(workspace=self.ws, user=self.user, role="manager")
        self.client.force_login(self.user)
        self.client.defaults["HTTP_HOST"] = "127.0.0.1"
        self.instruction = {
            "name": "Runbook helper",
            "project": "assistant",
            "prompt": "Use only supplied evidence.",
            "judge": False,
            "fields": ["team"],
        }

    def post(self, route, op, **data):
        return self.client.post(ROOT + route, {"op": op, **data}, content_type="application/json")

    def make_agent(self, **extra):
        r = self.post("registry", "save", **{**self.instruction, **extra})
        self.assertEqual(r.status_code, 200, r.content[:200])
        return r.json()


class StudioAgentTests(PersonalCase):
    def test_source_history_requires_visible_runs_and_the_original_passage(self):
        doc = self.post("knowledge", "add", title="Support", text="File within five days.").json()
        key = doc["id"]
        ref = {"ref": f"D{key}.1", "title": doc["title"], "text": "File within five days."}

        def record(actor=ACTOR, source=ref):
            return self.ws.project_runs.create(
                actor=actor,
                project="assistant",
                source="private",
                report={"references": [source], "output": {"citation": ref["ref"]}, "passed": True},
            )

        visible = record()
        record(actor="another-actor")
        record(source={**ref, "text": "The rules have changed."})
        record(source={**ref, "ref": f"D{key}0.1"})
        record(source={**ref, "title": "Different source"})
        url = ROOT + f"knowledge?id={key}"
        data = self.client.get(url).json()["evidence"]
        self.assertEqual([item["id"] for item in data], [visible.pk])
        foreign = Workspace.objects.create(source="other", name="Other")
        private = foreign.reference_docs.create(title="Hidden", text="private", pieces=["private"])
        self.assertEqual(self.client.get(ROOT + f"knowledge?id={private.pk}").status_code, 404)
        self.assertNotIn("evidence", self.client.get(ROOT + "knowledge").json()["documents"][0])

    def test_versions_require_a_head_and_can_be_pinned(self):
        a = self.make_agent()
        b = self.make_agent(agent=a["agent"], head=1, prompt="Second revision")
        self.assertEqual(b["version"], 2)
        conflict = self.post("registry", "save", agent=a["agent"], head=1, **self.instruction)
        self.assertEqual(conflict.status_code, 409)
        self.post("registry", "publish", revision=a["id"])
        listing = self.client.get(ROOT + "registry").json()
        self.assertEqual(listing["agents"][0]["published"], a["id"])
        self.assertEqual(listing["agents"][0]["versions"][0]["id"], b["id"])
        self.assertEqual(listing["agents"][0]["versions"][1]["prompt"], self.instruction["prompt"])
        with override_settings(DEMO=True):
            self.assertEqual(self.client.get(ROOT + "registry").status_code, 403)
        self.assertEqual(
            self.post("registry", "save", **{**self.instruction, "tools": ["shell"]}).status_code,
            400,
        )

    @patch("apps.projects.runtime.structured")
    def test_real_retrieval_and_bound_citations(self, model):
        doc = self.post(
            "knowledge",
            "add",
            title="Returns",
            text="For broken items contact the dispatch desk within 5 days.",
        ).json()
        self.post("knowledge", "add", title="Unrelated", text="A different dispatch desk.")
        hit = self.post("knowledge", "search", query="broken items", documents=[doc["id"]]).json()[
            "matches"
        ][0]
        a = self.make_agent(documents=[doc["id"]], tools=["knowledge"])
        source = dict(project="assistant", revision=a["id"], text="Who handles broken items?")
        inspect = self.post("projects", "inspect", **source).json()
        self.assertEqual(inspect["data"]["references"], [hit])
        model.return_value = (
            {"answer": "Dispatch desk", "citation": hit["ref"], "team": "Dispatch"},
            {},
        )
        r = self.post("projects", "run", signature=inspect["signature"], **source).json()
        self.assertTrue(r["passed"])
        self.assertEqual(r["agent"]["version"], 1)
        self.assertNotIn("Unrelated", str(model.call_args))
        schema = model.call_args.args[4]
        self.assertEqual(schema["required"], ["answer", "citation", "team"])
        self.assertEqual(schema["properties"]["answer"], {"type": "string"})
        self.assertFalse(schema["additionalProperties"])
        model.return_value = ({"answer": "Dispatch", "citation": "unknown", "team": "Dispatch"}, {})
        r = self.post("projects", "run", signature=inspect["signature"], **source).json()
        self.assertFalse(r["passed"])
        # A passage delivered to the model is distinct from a valid citation.
        url = ROOT + "knowledge?id=" + str(doc["id"])
        evidence = self.client.get(url).json()["evidence"]
        self.assertEqual([item["cited"] for item in evidence], [None, hit["ref"]])
        self.assertEqual([item["passed"] for item in evidence], [False, True])
        self.assertEqual(evidence[0]["id"], r["id"])
        self.assertEqual(evidence[0]["passages"], [hit["ref"]])
        self.assertEqual(evidence[1]["agent"]["id"], a["id"])
        self.assertNotIn(source["text"], str(evidence))
        self.assertNotIn("output", evidence[0])
        self.post("knowledge", "archive", id=doc["id"])
        self.assertEqual(self.client.get(url).json()["evidence"], evidence)
        self.assertEqual(
            self.post("projects", "run", signature=inspect["signature"], **source).status_code, 400
        )
        self.assertEqual(model.call_count, 2)

    def test_context_isolated_and_refs_are_validated(self):
        doc = self.post(
            "knowledge", "add", title="Billing", text="Review the disputed invoice."
        ).json()
        self.assertEqual(self.post("knowledge", "search", query="desert").json()["matches"], [])
        self.assertEqual(
            self.post(
                "registry", "save", documents=[-1], tools=["knowledge"], **self.instruction
            ).status_code,
            400,
        )
        self.assertEqual(self.post("knowledge", "archive", id=doc["id"]).status_code, 200)
        self.assertFalse(self.post("knowledge", "search", query="billing").json()["matches"])
        self.assertEqual(self.post("knowledge", "restore", id=doc["id"]).status_code, 200)
        self.assertEqual(self.client.get(ROOT + "knowledge").json()["documents"][0]["chunks"], 1)

    @patch("apps.projects.runtime.structured")
    def test_explicit_generation_and_judge_models(self, model):
        rev = self.make_agent(
            model="gemini-3.1-flash-lite",
            judge=True,
            judge_model="gemini-3.5-flash-lite",
            rubric="Check the date.",
        )
        source = {"project": "assistant", "revision": rev["id"], "text": "When?"}
        sig = self.post("projects", "inspect", **source).json()["signature"]
        usage = {"prompt_tokens": 100, "completion_tokens": 10}
        model.side_effect = [
            ({"answer": "Tomorrow", "citation": "", "team": "Support"}, usage),
            ({"score": 4, "reason": "Clear."}, usage),
        ]
        data = self.post("projects", "run", **source, signature=sig, model="bad").json()
        calls = model.call_args_list
        self.assertEqual(
            [c.args[0].model for c in calls], ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]
        )
        self.assertIn("Check the date.", calls[1].args[1])
        self.assertEqual(data["trace"][-1]["model"], "gemini-3.5-flash-lite")
        self.assertAlmostEqual(data["trace"][-1]["usd"], 0.000055)
        self.assertEqual(data["model"], "gemini-3.1-flash-lite")
        self.assertEqual(
            self.post("registry", "save", model="other", **self.instruction).status_code, 400
        )
