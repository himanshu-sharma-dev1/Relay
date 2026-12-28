from unittest.mock import patch

from .test_studio_agents import PersonalCase


class PromptTemplates(PersonalCase):
    sample = {
        "source": "Write {{count}} {{tone}} steps. Keep it {{tone}}.",
        "values": {"count": 2, "tone": "short"},
    }

    @patch("apps.projects.runtime.structured")
    def test_pin_settings_and_send_only_rendered_text(self, call):
        template = self.sample
        rev = self.make_agent(template=template, prompt="Write 2 short steps. Keep it short.")
        self.assertEqual(rev["template"], template)
        call.return_value = (
            {"answer": "Ask for an invoice.", "citation": "", "team": "Billing"},
            {},
        )
        body = {"revision": rev["id"], "project": "assistant", "text": "My bill is {{tone}}."}
        preview = self.post("projects", "inspect", **body).json()
        res = self.post("projects", "run", signature=preview["signature"], **body)
        self.assertEqual(res.status_code, 200)
        self.assertTrue(call.call_args.args[1].startswith("Write 2 short steps. Keep it short."))
        self.assertIn("{{tone}}", call.call_args.args[2]["text"])

    def test_reject_missing_extra_mistyped_or_unreviewed_values(self):
        for values in [
            {"count": 2},
            {"count": 1.35, "tone": "short"},
            {"count": 2, "tone": "short", "extra": "x"},
            {"count": 2, "tone": []},
            {"count": 2, "tone": ""},
        ]:
            r = self.post(
                "registry",
                "save",
                **{
                    **self.instruction,
                    "template": {**self.sample, "values": values},
                    "prompt": "Write 2 short steps. Keep it short.",
                },
            )
            self.assertEqual(r.status_code, 400)
        for source in ["{{account.email}}", "{{upper()}}", "{{team", "{{constructor}}"]:
            r = self.post(
                "registry",
                "save",
                **{
                    **self.instruction,
                    "template": {"source": source, "values": {}},
                    "prompt": source,
                },
            )
            self.assertEqual(r.status_code, 400)
        stale = self.post("registry", "save", **{**self.instruction, "template": self.sample})
        self.assertEqual(stale.status_code, 400)
        self.assertFalse(self.ws.custom_agents.exists())
