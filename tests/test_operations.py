from datetime import timedelta

from django.test import Client, TestCase
from django.utils import timezone

from apps.incidents.models import Incident
from apps.ingestion.models import Enquiry


class OperationsTests(TestCase):
    def setUp(self):
        self.client.post("/api/v1/demo/runs")
        self.row = Enquiry.objects.get(scenario="no-owner")
        self.rules = "/api/v1/rules"
        self.board = "/api/v1/board"
        self.policy = dict(
            name="Route ownership issues",
            outcome="mismatch",
            branch="east",
            priority="critical",
            owner="Demo operator",
            minutes=10,
            tag="Dispatch",
        )

    def post(self, path, **data):
        return self.client.post(path, data, content_type="application/json")

    def test_rule_preview_apply_and_repeat(self):
        preview = self.post(self.rules, operation="preview", **self.policy).json()
        self.assertEqual(preview["count"], 2)
        self.assertFalse(Incident.objects.filter(priority="critical").exists())
        rule = self.post(self.rules, operation="publish", **self.policy).json()
        self.assertEqual(
            self.post(self.rules, operation="apply", id=rule["id"], version=1).json()["changed"], 2
        )
        self.assertEqual(
            self.post(self.rules, operation="apply", id=rule["id"], version=1).json()["changed"], 0
        )
        case = self.row.incident
        self.assertEqual(case.priority, "critical")
        self.assertEqual(case.owner, "Demo operator")
        self.assertEqual(case.due_at - case.opened_at, timedelta(minutes=10))
        self.assertEqual(
            self.post(self.rules, operation="pause", id=rule["id"], version=1).status_code, 200
        )
        self.assertEqual(
            self.post(self.rules, operation="apply", id=rule["id"], version=1).status_code, 409
        )

    def test_new_incident_routing(self):
        self.post(self.rules, operation="publish", **self.policy)
        row = Enquiry.objects.get(scenario="happy-path")
        self.post(f"/api/v1/incidents/{row.pk}/simulate", revision=1, scenario="unassigned")
        self.assertEqual(Incident.objects.get(enquiry=row).priority, "critical")
        self.post(f"/api/v1/incidents/{row.pk}/simulate", revision=2, scenario="reconnected")
        self.assertEqual(Incident.objects.get(enquiry=row).status, "closed")

    def test_bulk_action_rolls_back_on_conflict(self):
        items = self.client.get(self.board).json()["items"][:2]
        refs = [{"id": v["id"], "version": v["version"], "revision": v["revision"]} for v in items]
        self.assertEqual(
            self.post(self.board, operation="acknowledge", items=refs).json()["changed"], 2
        )
        self.assertEqual(self.post(self.board, operation="escalate", items=refs).status_code, 409)
        self.assertEqual(Incident.objects.filter(phase="working").count(), 2)
        refs[0]["version"] += 1
        self.assertEqual(self.post(self.board, operation="escalate", items=refs).status_code, 409)
        self.assertFalse(Incident.objects.filter(phase="escalated").exists())
        self.assertEqual(
            self.post(self.board, operation="assign", items=[refs[0]], value="unknown").status_code,
            400,
        )

    def test_snooze_and_due(self):
        case = self.row.incident
        data = {"id": self.row.pk, "revision": 1, "version": case.version}
        self.assertEqual(
            self.post(self.board, operation="snooze", items=[data], value="60").status_code, 200
        )
        case.refresh_from_db()
        self.assertTrue(case.snoozed_until > timezone.now())
        case.snoozed_until = timezone.now() - timedelta(minutes=1)
        case.save()
        board = self.client.get(self.board).json()
        self.assertEqual(next(i for i in board["items"] if i["id"] == self.row.pk)["phase"], "open")
        self.assertTrue(self.client.get("/api/v1/activity").json()["items"])

    def test_scope_and_validation(self):
        other = Client()
        other.post("/api/v1/demo/runs")
        ref = {"id": self.row.pk, "revision": 1, "version": 1}
        self.assertEqual(
            other.post(
                self.board,
                {"items": [ref], "operation": "escalate"},
                content_type="application/json",
            ).status_code,
            409,
        )
        self.assertEqual(
            self.post(self.board, items=[ref, ref], operation="assign").status_code, 400
        )
        self.assertEqual(
            self.post(
                self.rules, operation="publish", **{**self.policy, "minutes": -5}
            ).status_code,
            400,
        )
        self.assertEqual(
            self.post(
                self.rules, operation="publish", **{**self.policy, "owner": "other"}
            ).status_code,
            400,
        )
