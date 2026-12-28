from unittest.mock import patch

from .test_studio_agents import ROOT, PersonalCase


class PipelineTests(PersonalCase):
    def make_pair(self):
        a = self.make_agent()
        b = self.make_agent(name="Quality reviewer", fields=[])
        steps = [
            {"revision": a["id"], "gate": "team", "equals": "Billing", "review": True},
            {"revision": b["id"]},
        ]
        created = self.post("pipelines", "save", name="Refund check", steps=steps)
        self.assertEqual(created.status_code, 200, created.content[:80])
        return created.json()

    def start(self, chain):
        args = dict(pipeline=chain["id"], text="My bill shows a duplicate payment.")
        self.assertEqual(self.post("pipelines", "start", **args).status_code, 400)
        sig = self.post("pipelines", "inspect", **args).json()["signature"]
        return self.post("pipelines", "start", **args, signature=sig).json()

    @patch("apps.projects.runtime.structured")
    def test_paused_run_moves_only_after_explicit_confirmation(self, model):
        chain = self.make_pair()
        run = self.start(chain)
        self.assertFalse(model.called)
        model.side_effect = [
            ({"answer": "Please send the reference.", "citation": "", "team": "Billing"}, {}),
            ({"answer": "Grounded answer.", "citation": ""}, {}),
        ]
        step = self.post("pipelines", "advance", id=run["id"], version=run["version"]).json()
        self.assertEqual(step["state"], "review")
        self.assertEqual(model.call_count, 1)
        self.assertEqual(
            self.post("pipelines", "advance", id=run["id"], version=step["version"]).status_code,
            409,
        )
        self.assertEqual(
            self.post("pipelines", "approve", id=run["id"], version=run["version"]).status_code, 409
        )
        next_step = self.post("pipelines", "approve", id=run["id"], version=step["version"]).json()
        end = self.post("pipelines", "advance", id=run["id"], version=next_step["version"]).json()
        self.assertEqual(end["state"], "complete")
        self.assertEqual(len(end["runs"]), 2)
        self.assertEqual(model.call_args.args[2]["prior_output"]["team"], "Billing")
        self.assertEqual(self.client.get(ROOT + "pipelines?id=" + str(run["id"])).json(), end)
        self.assertEqual(
            self.post("pipelines", "advance", id=run["id"], version=end["version"]).status_code, 409
        )
        self.assertEqual(end["events"][1]["action"], "approve")

    @patch("apps.projects.runtime.structured")
    def test_gate_and_checks_block_downstream_calls(self, model):
        chain = self.make_pair()
        model.side_effect = [
            ({"answer": "Need review", "citation": "", "team": "Dispatch"}, {}),
            ({"answer": "Bad reference", "citation": "made up", "team": "Billing"}, {}),
        ]
        for expected in ("condition", "blocked"):
            run = self.start(chain)
            final = self.post("pipelines", "advance", id=run["id"], version=run["version"]).json()
            self.assertEqual(final["state"], expected)
            self.assertEqual(
                self.post(
                    "pipelines", "approve", id=run["id"], version=final["version"]
                ).status_code,
                409,
            )
        self.assertEqual(model.call_count, 2)

    def test_validates_every_version_and_gate(self):
        a = self.make_agent()
        v = {"revision": a["id"]}
        self.assertEqual(self.post("pipelines", "save", name="x", steps=[v]).status_code, 400)
        self.assertEqual(
            self.post(
                "pipelines", "save", name="x", steps=[dict(v, gate="hidden", equals="x"), v]
            ).status_code,
            400,
        )
        self.assertEqual(
            self.post("pipelines", "save", name="x", steps=[v, {"revision": 99999}]).status_code,
            404,
        )
