from unittest.mock import patch

from .test_studio_agents import ROOT, PersonalCase


class OptimizerTests(PersonalCase):
    def dataset(self, name, text, **extras):
        return self.post(
            "datasets",
            "save",
            name=name,
            project="assistant",
            cases=[dict(text=text, expect={"team": "Dispatch"}, **extras)],
        ).json()["id"]

    def setUp(self):
        super().setUp()
        self.agent = self.make_agent()
        self.post("registry", "publish", revision=self.agent["id"])
        setup = dict(
            dataset=self.dataset("Training", "Lost parcel", group="parcel-A"),
            baseline=self.agent["id"],
        )
        p = self.post("experiments", "preview", **setup).json()
        e = self.post("experiments", "start", **setup, signature=p["signature"]).json()
        self.source = self.step(e["id"], 0, "Billing")["id"]
        self.form = {
            "source": self.source,
            "validation": self.dataset("Validation", "Delay query"),
            "holdout": self.dataset("Holdout", "Holdout secret"),
        }
        self.draft = {"prompt": "Always name the responsible team.", "effect": "Clarify routing."}

    def step(self, pk, step, team):
        with patch(
            "apps.projects.runtime.structured",
            return_value=(
                {"team": team, "citation": "", "answer": "Ask dispatch"},
                {"prompt_tokens": 80, "completion_tokens": 6},
            ),
        ):
            return self.post("experiments", "advance", id=pk, step=step).json()

    def trial(self, candidate, stage):
        form = {"candidate": candidate, "stage": stage}
        check = self.post("optimizer", "inspect_trial", **form).json()
        result = self.post("optimizer", "start_trial", **form, signature=check["signature"])
        self.assertEqual(result.status_code, 200, result.content[:170])
        return result.json()["id"]

    @patch("apps.projects.optimizer.structured")
    def test_frozen_splits_reject_duplicates_and_hide_validation_from_generation(self, model):
        dup = self.dataset("Dup", "LOST   parcel")
        group = self.dataset("Related", "Same family", group="parcel-A")
        for validation in (dup, group, self.form["holdout"]):
            self.assertEqual(
                self.post(
                    "optimizer", "preview", **{**self.form, "validation": validation}
                ).status_code,
                400,
            )
        seen = self.post("optimizer", "preview", **self.form).json()
        self.assertNotIn("Holdout secret", str(seen))
        model.return_value = (
            {"drafts": [self.draft]},
            {"prompt_tokens": 100, "completion_tokens": 25},
        )
        made = self.post("optimizer", "generate", signature=seen["signature"], **self.form).json()
        self.assertNotIn("Holdout secret", str(model.call_args))
        self.assertNotIn("Delay query", str(model.call_args))
        self.assertEqual(made["usage"]["output"], 25)
        model.return_value = ({"drafts": [{**self.draft, "tools": ["builds"]}]}, {})
        self.assertEqual(
            self.post(
                "optimizer", "generate", signature=seen["signature"], **self.form
            ).status_code,
            400,
        )

    def test_validation_before_holdout_then_explicit_release_and_rollback(self):
        p = self.post("optimizer", "preview", **self.form).json()
        batch = self.post(
            "optimizer", "manual", **self.form, signature=p["signature"], **self.draft
        ).json()
        candidate = self.post("optimizer", "save", batch=batch["id"], position=0).json()
        self.assertEqual(
            self.post("optimizer", "save", batch=batch["id"], position=0).json()["id"],
            candidate["id"],
        )
        self.assertEqual(
            self.post("registry", "publish", revision=candidate["revision"]).status_code, 400
        )
        self.assertEqual(
            self.post(
                "optimizer", "inspect_trial", candidate=candidate["id"], stage="holdout"
            ).status_code,
            400,
        )
        val = self.trial(candidate["id"], "validation")
        self.step(val, 0, "Billing")
        self.step(val, 1, "Dispatch")
        final = self.trial(candidate["id"], "holdout")
        self.step(final, 0, "Billing")
        self.step(final, 1, "Dispatch")
        self.assertEqual(self.ws.custom_agents.get().published_id, self.agent["id"])
        verdict = self.post("releases", "check", experiment=final).json()
        self.assertTrue(verdict["verdict"]["passed"])
        receipt = self.post(
            "releases", "publish", experiment=final, signature=verdict["signature"]
        ).json()
        self.assertEqual(self.ws.custom_agents.get().published_id, candidate["revision"])
        plan = self.post("releases", "preview_rollback", release=receipt["id"]).json()
        self.assertEqual(
            self.post("releases", "rollback", release=receipt["id"], signature="stale").status_code,
            409,
        )
        self.assertEqual(
            self.post(
                "releases", "rollback", release=receipt["id"], signature=plan["signature"]
            ).status_code,
            200,
        )
        self.assertEqual(self.ws.custom_agents.get().published_id, self.agent["id"])
        self.assertEqual(
            self.post(
                "releases", "rollback", release=receipt["id"], signature=plan["signature"]
            ).status_code,
            409,
        )

    def test_human_decline_does_not_change_publication(self):
        p = self.post("optimizer", "preview", **self.form).json()
        batch = self.post(
            "optimizer", "manual", **self.form, signature=p["signature"], **self.draft
        ).json()
        item = self.post("optimizer", "save", batch=batch["id"], position=0).json()
        self.post("optimizer", "decline", candidate=item["id"], reason="Too prescriptive")
        result = self.client.get(ROOT + "optimizer", {"source": self.source}).json()
        self.assertEqual(result["batches"][0]["candidates"][0]["declined"], "Too prescriptive")
        self.assertEqual(self.ws.custom_agents.get().published_id, self.agent["id"])
