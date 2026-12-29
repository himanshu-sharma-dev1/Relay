from unittest.mock import patch

from django.test import override_settings

from .test_studio_agents import ROOT, PersonalCase


class WorkspaceTests(PersonalCase):
    @patch("apps.projects.sources.fielddesk_items", return_value=[])
    def test_workspace_summary_scopes_real_counts_and_redacts_contents(self, _):
        self.make_agent()
        self.ws.project_runs.create(
            actor="different",
            project="support",
            source="Hidden",
            signature="111",
            model="example",
            prompt="other",
            report={},
        )
        self.ws.project_runs.create(
            actor=self.user.username,
            project="support",
            source="Manual input",
            signature="123",
            model="example",
            prompt="sensitive instruction",
            report={
                "trace": [{"label": "Generate", "ms": 1000}],
                "passed": False,
                "output": {"reply": "secret output"},
                "checks": {"Team": False},
                "ms": 1001.1,
            },
        )
        response = self.client.get(ROOT + "workspace-home")
        self.assertEqual(response.status_code, 200)
        info = response.json()
        self.assertEqual(info["totals"]["runs"], 1)
        self.assertEqual(info["totals"]["agents"], 1)
        self.assertEqual(len(info["runs"]), 1)
        self.assertNotIn("secret output", str(info))
        self.assertNotIn("sensitive instruction", str(info))
        self.assertNotIn("Hidden", str(info))
        with override_settings(DEMO=True):
            self.assertEqual(self.client.get(ROOT + "workspace-home").status_code, 403)

    @patch("apps.projects.sources.fielddesk_items", return_value=[])
    def test_task_selection_precedes_history_limits_and_keeps_card_context(self, _):
        from apps.projects.models import ProjectRun

        def record(task):
            return ProjectRun(
                workspace=self.ws,
                actor=self.user.username,
                project=task,
                source="Manual input",
                model="test",
                signature="123",
                prompt="private",
                report={"trace": [], "passed": True, "ms": 1},
            )

        invoice = record("invoice")
        invoice.save()
        ProjectRun.objects.bulk_create([record("assistant") for _ in range(251)])
        for endpoint, key in (
            ("workspace-home", "runs"),
            ("traces", "runs"),
            ("projects", "history"),
        ):
            with self.subTest(endpoint=endpoint):
                response = self.client.get(ROOT + endpoint, {"task": "invoice"})
                self.assertEqual(response.status_code, 200)
                self.assertEqual([r["id"] for r in response.json()[key]], [invoice.id])
                self.assertEqual(
                    self.client.get(ROOT + endpoint, {"task": "unknown"}).status_code, 400
                )
        home = self.client.get(ROOT + "workspace-home", {"task": "support"}).json()
        self.assertEqual(home["runs"], [])
        self.assertEqual(home["totals"]["runs"], 0)
        self.assertEqual(home["byTask"]["invoice"]["latest"], invoice.pk)
        self.assertEqual(home["byTask"]["assistant"]["count"], 251)
        self.assertEqual(
            self.client.get(ROOT + "traces", {"task": "support", "focus": invoice.pk}).status_code,
            404,
        )
