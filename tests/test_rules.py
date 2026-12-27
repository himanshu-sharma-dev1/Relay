from django.test import TestCase

from apps.verification.rules import decide
from apps.verification.scenarios import fixtures, seed
from apps.verification.services import record
from apps.workspaces.models import Workspace


class RulesTests(TestCase):
    def test_all_cases(self):
        ws = Workspace.objects.create(name="Demo", sandbox=True, source="demo")
        seed(ws)
        for case in fixtures():
            row = ws.enquiry_set.get(scenario=case["case_id"])
            self.assertEqual(row.observations.get().status, case["expected"], case["case_id"])
        record(
            row,
            jobs=[dict(job_id="1", branch="east", owner="a", enquiry_id=row.external_id)],
            fresh=True,
            complete=True,
        )
        self.assertEqual(row.observations.count(), 2)
        self.assertEqual(row.incident.status, "closed")

    def test_conflicting_versions(self):
        job = {"job_id": "1", "enquiry_id": "A", "owner": "Sam", "branch": "east"}
        self.assertEqual(
            decide(
                enquiry_id="A",
                branch="east",
                age_seconds=300,
                fresh=True,
                complete=True,
                jobs=[job, {**job, "owner": "Alex"}],
            ).status,
            "unknown",
        )
