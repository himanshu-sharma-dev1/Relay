from datetime import timedelta

from django.test import TestCase
from django.utils import timezone

from apps.incidents.models import Incident
from apps.verification.services import inspect_snapshot
from apps.workspaces.models import Workspace


class MonitorTests(TestCase):
    path = "/api/v1/overview"

    def setUp(self):
        self.client.post("/api/v1/demo/runs")
        self.ws = Workspace.objects.get()

    def test_link_weights_match_inbox_filters(self):
        report = self.client.get(self.path).json()
        self.assertEqual(report["total"], 15)
        self.assertEqual(sum(i["count"] for i in report["flows"]), 15)
        self.assertEqual(report["silent"], 5)
        self.assertEqual(report["warnings"], 1)
        for flow in report["flows"]:
            query = {"q": "attempt:" + flow["attempt"], "status": flow["status"]}
            self.assertEqual(
                self.client.get("/api/v1/outcomes", query).json()["total"], flow["count"]
            )
        for group in report["reasons"]:
            self.assertEqual(
                self.client.get("/api/v1/outcomes", {"q": "reason:" + group["reason"]}).json()[
                    "total"
                ],
                group["count"],
            )
        self.assertEqual(
            self.client.get(
                "/api/v1/outcomes", {"q": "attempt:warning", "status": "verified"}
            ).json()["total"],
            1,
        )

    def test_only_latest_observation_and_newest_attempt(self):
        row = self.ws.enquiry_set.get(scenario="no-owner")
        row.snapshot.jobs[0]["owner"] = "desk"
        row.snapshot.save()
        inspect_snapshot(row)
        self.ws.delivery_set.create(attempt="error", event_id="later", enquiry=row)
        report = self.client.get(self.path).json()
        self.assertEqual(report["total"], 15)
        self.assertEqual(report["silent"], 4)
        self.assertEqual(report["warnings"], 2)
        self.assertEqual(report["work"]["open"], 9)

    def test_deadlines_and_scope(self):
        row = self.ws.enquiry_set.get(scenario="no-owner")
        Incident.objects.filter(enquiry=row).update(
            owner="Demo operator", due_at=timezone.now() - timedelta(seconds=10)
        )
        report = self.client.get(self.path).json()
        self.assertEqual(report["work"]["overdue"], 1)
        self.assertEqual(report["next"][0]["key"], row.external_id)
        self.assertEqual(
            self.client.get("/api/v1/outcomes", {"q": "sla:overdue"}).json()["rows"][0]["key"],
            row.external_id,
        )
        self.assertEqual(
            self.client.get("/api/v1/outcomes", {"q": "assigned:Demo operator"}).json()["total"], 1
        )
        self.assertEqual(self.client.get("/api/v1/outcomes", {"q": "assigned:"}).json()["total"], 9)
        self.assertEqual(self.client.get(self.path, {"branch": "west"}).json()["total"], 0)
        self.assertEqual(self.client.get(self.path, {"period": "1h"}).status_code, 400)
        self.ws.enquiry_set.update(submitted_at=timezone.now() - timedelta(days=2))
        self.assertEqual(self.client.get(self.path, {"period": "24h"}).json()["total"], 0)

    def test_folders_represent_global_lists(self):
        scoped = self.client.get(
            "/api/v1/outcomes", {"q": "attempt:success", "status": "review"}
        ).json()
        self.assertEqual(scoped["counts"]["review"], 5)
        self.assertEqual(scoped["total"], 5)
        self.assertEqual(scoped["folders"], {"all": 15, "mine": 0, "review": 6})

    def test_no_transport_claim(self):
        self.ws.delivery_set.all().delete()
        self.assertEqual(
            self.client.get("/api/v1/outcomes", {"q": "attempt:unreported"}).json()["total"], 15
        )
        report = self.client.get(self.path).json()
        self.assertEqual({i["attempt"] for i in report["flows"]}, {"unreported"})
        self.assertEqual(report["silent"], 0)
