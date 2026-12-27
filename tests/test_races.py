from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.db import connections
from django.test import TransactionTestCase, skipUnlessDBFeature

from apps.recovery.services import preview, review
from apps.verification.scenarios import seed
from apps.workspaces.models import Workspace


@skipUnlessDBFeature("has_select_for_update")
class ApprovalRace(TransactionTestCase):
    def test_two_reviewers_one_effect(self):
        ws = Workspace.objects.create(source="test", sandbox=True, name="Test")
        seed(ws)
        row = ws.enquiry_set.get(scenario="no-owner")
        plan = preview(row, 1, "author")
        gate = Barrier(2)

        def run(actor):
            try:
                gate.wait(timeout=10)
                return review(row, plan.pk, actor, "ok", True).state
            finally:
                connections.close_all()

        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(
                list(pool.map(run, ["reviewer1", "reviewer2"])), ["verified", "verified"]
            )
        self.assertEqual(row.observations.count(), 2)
        self.assertEqual(row.activity.filter(action__contains="Plan ").count(), 1)
