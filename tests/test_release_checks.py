from unittest.mock import patch

from django.test import override_settings

from .test_studio_agents import ROOT, PersonalCase


class ReleaseTests(PersonalCase):
    def paired(self, second="Billing", usage=True):
        first = self.make_agent()
        new = self.make_agent(agent=first["agent"], head=1, prompt="Use the policy only.")
        self.post("registry", "publish", revision=first["id"])
        dataset = self.post(
            "datasets",
            "save",
            name="Refunds",
            project="assistant",
            cases=[{"text": "I was billed twice.", "expect": {"team": "Billing"}}],
        ).json()
        args = {"dataset": dataset["id"], "baseline": first["id"], "candidate": new["id"]}
        preview = self.post("experiments", "preview", **args).json()
        exp = self.post("experiments", "start", **args, signature=preview["signature"]).json()
        self.assertEqual(self.post("releases", "check", experiment=exp["id"]).status_code, 400)
        with patch("apps.projects.runtime.structured") as model:
            for i, team in enumerate(["Billing", second]):
                model.return_value = (
                    {"answer": "Give us the invoice number.", "citation": "", "team": team},
                    {"prompt_tokens": 120, "completion_tokens": 25} if usage else {},
                )
                self.assertEqual(
                    self.post("experiments", "advance", id=exp["id"], step=i).status_code, 200
                )
        return exp["id"], first, new

    def test_publish_exact_tested_version_and_keep_the_decision(self):
        key, first, new = self.paired()
        params = {
            "experiment": key,
            "limits": {"min_match": 1, "max_usd": 0.03, "max_p95_ms": 30000},
        }
        check = self.post("releases", "check", **params).json()
        self.assertTrue(check["verdict"]["passed"])
        self.assertEqual(check["target"], new["version"])
        self.assertEqual(check["current"], first["version"])
        self.assertEqual(self.post("releases", "publish", **params).status_code, 409)
        result = self.post("releases", "publish", signature=check["signature"], **params)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(self.ws.custom_agents.get().published_id, new["id"])
        self.assertEqual(
            self.post("releases", "publish", signature=check["signature"], **params).status_code,
            409,
        )
        data = self.client.get(ROOT + "releases").json()
        self.assertEqual(len(data["history"]), 1)
        self.assertEqual(data["history"][0]["experiment"], key)
        self.assertEqual(data["history"][0]["limits"], params["limits"])
        with override_settings(DEMO=True):
            self.assertEqual(self.client.get(ROOT + "releases").status_code, 403)
        self.assertEqual(self.post("releases", "check", experiment=key + 1).status_code, 404)

    def test_previous_workspace_model_cannot_be_silently_substituted(self):
        key, first, second = self.paired()
        version = self.ws.custom_agents.get().versions.get(pk=second["id"])
        version.config.pop("model")
        version.save()
        with override_settings(RELAY_GEMINI_MODEL="other"):
            checked = self.post("releases", "check", experiment=key).json()
            self.assertTrue(checked["verdict"]["passed"])
            self.assertNotEqual(checked["tested_models"], [checked["model"]])
            self.assertEqual(
                self.post(
                    "releases", "publish", experiment=key, signature=checked["signature"]
                ).status_code,
                400,
            )
            self.assertEqual(self.ws.custom_agents.get().published_id, first["id"])

    def test_regressions_never_publish_even_if_threshold_is_low(self):
        key, first, _ = self.paired(second="Dispatch")
        params = {"experiment": key, "limits": {"min_match": 0}}
        result = self.post("releases", "check", **params).json()
        self.assertIn("regression", result["verdict"]["reasons"])
        self.assertEqual(
            self.post("releases", "publish", signature=result["signature"], **params).status_code,
            400,
        )
        self.assertEqual(self.ws.custom_agents.get().published_id, first["id"])

    def test_spend_requires_complete_prices_and_decision_is_bound_to_current_release(self):
        key, first, _ = self.paired(usage=False)
        bad = self.post("releases", "check", experiment=key, limits={"max_usd": 1}).json()
        self.assertIn("cost_unknown", bad["verdict"]["reasons"])
        valid = self.post("releases", "check", experiment=key).json()
        self.assertEqual(
            self.post("releases", "check", experiment=key, limits={"min_match": 1.5}).status_code,
            400,
        )
        self.assertEqual(
            self.post(
                "releases",
                "publish",
                experiment=key,
                signature=valid["signature"],
                limits={"min_match": 0.5},
            ).status_code,
            409,
        )
        self.post("registry", "unpublish", revision=first["id"])
        self.assertEqual(
            self.post(
                "releases", "publish", experiment=key, signature=valid["signature"]
            ).status_code,
            409,
        )
        self.assertIsNone(self.ws.custom_agents.get().published_id)
