from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import CommandError, call_command
from django.db import IntegrityError, transaction
from django.test import TestCase, override_settings

from apps.connectors.tasks import live
from apps.recovery.models import Plan
from apps.workspaces.models import Membership, Workspace


@override_settings(DEMO=False)
class TrainingTests(TestCase):
    def setUp(self):
        self.users = {}
        for name, role in (
            ("sender", "operator"),
            ("other", "operator"),
            ("reviewer", "reviewer"),
            ("reader", "viewer"),
        ):
            self.users[name] = get_user_model().objects.create_user(name)
            call_command(
                "enroll", name, role=role, training=True, source="dispatch-lab", stdout=StringIO()
            )
        self.ws = Workspace.objects.get()
        self.row = self.ws.enquiry_set.get(scenario="no-owner")
        self.path = f"/api/v1/incidents/{self.row.pk}"

    def act(self, user, operation, revision=1, **data):
        self.client.force_login(self.users[user])
        return self.client.post(
            self.path + "/" + operation,
            {"revision": revision, **data},
            content_type="application/json",
        )

    def test_real_separation_between_accounts(self):
        self.assertEqual(self.act("reader", "preview").status_code, 403)
        self.assertEqual(self.act("sender", "preview").status_code, 200)
        plan = Plan.objects.get()
        self.assertEqual(plan.proposer_id, self.users["sender"].pk)
        args = {"plan": plan.pk, "reason": "Matched source and owner"}
        self.assertEqual(self.act("other", "approve", **args).status_code, 403)
        self.assertEqual(self.act("sender", "cancel", **args).status_code, 403)
        self.assertEqual(self.act("reviewer", "approve", **args).status_code, 200)
        plan.refresh_from_db()
        self.assertEqual(plan.reviewer_id, self.users["reviewer"].pk)
        self.assertEqual(plan.state, "verified")
        self.assertEqual(self.row.observations.last().status, "verified")
        self.assertEqual(self.row.observations.count(), 2)
        self.assertFalse(live().exists())

    def test_reviewer_cannot_approve_own_work_after_rename(self):
        self.assertEqual(self.act("reviewer", "preview").status_code, 200)
        entry = Plan.objects.get()
        self.users["reviewer"].username = "new-reviewer"
        self.users["reviewer"].save()
        self.assertEqual(
            self.act("reviewer", "approve", plan=entry.id, reason="Self").status_code, 403
        )
        self.assertFalse(self.client.get(self.path).json()["plan"]["canReview"])
        self.assertFalse(self.row.snapshot.jobs[0]["owner"])

    def test_stale_revision_or_revoked_membership(self):
        self.act("sender", "preview")
        plan = Plan.objects.get()
        self.assertEqual(self.act("sender", "recheck").status_code, 200)
        self.assertEqual(
            self.act("reviewer", "approve", revision=2, plan=plan.pk, reason="Old").status_code, 409
        )
        Membership.objects.filter(user=self.users["reviewer"]).update(active=False)
        self.assertEqual(
            self.act("reviewer", "approve", revision=2, plan=plan.pk, reason="Old").status_code, 403
        )

    def test_shared_workspace_cannot_become_live_or_session_data(self):
        self.assertEqual(self.ws.enquiry_set.count(), 15)
        self.assertTrue(self.ws.training)
        self.assertTrue(self.ws.sandbox)
        with self.assertRaises(CommandError):
            call_command("enroll", "other", source="dispatch-lab", stdout=StringIO())
        with transaction.atomic():
            with self.assertRaises(IntegrityError):
                Workspace.objects.filter(pk=self.ws.pk).update(sandbox=False)
        self.client.force_login(self.users["sender"])
        data = self.client.get("/api/v1/outcomes").json()
        self.assertTrue(data["training"])
        self.assertFalse(data["labEnabled"])
        self.assertEqual(data["workspaceId"], self.ws.pk)
        self.assertEqual(self.client.post("/api/v1/demo/runs").status_code, 403)
        with self.settings(DEMO=True):
            session = self.client.session
            session["sandbox"] = self.ws.pk
            session.save()
            self.assertTrue(self.client.get("/api/v1/outcomes").json()["initialize"])
            self.client.post("/api/v1/demo/runs")
        self.assertTrue(Workspace.objects.filter(pk=self.ws.pk).exists())
