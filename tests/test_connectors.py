from unittest.mock import patch

from django.test import TestCase, override_settings
from django.utils import timezone

from apps.connectors.crm import lookup
from apps.connectors.tasks import check
from apps.ingestion.models import Enquiry
from apps.workspaces.models import Workspace


@override_settings(RELAY_CRM_URLS={"form": "http://localhost"})
class ConnectorTests(TestCase):
    @patch("httpx.Client.get")
    def test_pagination(self, get):
        item = dict(enquiry_id="e", job_id="j", branch="east", owner="a")
        get.return_value.json.side_effect = [
            dict(as_of=timezone.now().isoformat(), complete=True, next_cursor="x", jobs=[]),
            dict(as_of=timezone.now().isoformat(), complete=True, jobs=[item]),
        ]
        self.assertEqual(lookup("form", "e")["jobs"], [item])
        self.assertEqual(get.call_count, 2)

    @patch("httpx.Client.get")
    def test_incomplete(self, get):
        get.return_value.json.return_value = {"complete": False, "jobs": []}
        self.assertFalse(lookup("form", "e")["complete"])

    def test_due_and_retry(self):
        ws = Workspace.objects.create(source="offline", name="Offline")
        row = Enquiry.objects.create(
            workspace=ws,
            external_id="e",
            branch="east",
            submitted_at=timezone.now(),
            next_check=timezone.now(),
        )
        check(row.pk)
        check(row.pk)
        self.assertEqual(row.observations.get().status, "unknown")

    @patch("apps.connectors.tasks.lookup")
    def test_expired_lease_after_interrupted_read(self, read):
        from datetime import timedelta

        ws = Workspace.objects.create(source="form", name="Form")
        row = Enquiry.objects.create(
            workspace=ws,
            external_id="e",
            branch="east",
            submitted_at=timezone.now(),
            next_check=timezone.now(),
        )
        read.side_effect = RuntimeError("worker stopped")
        with self.assertRaises(RuntimeError):
            check(row.pk)
        self.assertFalse(row.observations.exists())
        read.side_effect = None
        read.return_value = {
            "jobs": [dict(job_id="j", enquiry_id="e", branch="east", owner="a")],
            "complete": True,
            "fresh": True,
        }
        Enquiry.objects.filter(pk=row.pk).update(next_check=timezone.now() - timedelta(seconds=1))
        check(row.pk)
        self.assertEqual(row.observations.get().status, "verified")


@override_settings(RELAY_HUBSPOT_SOURCE="hs", RELAY_HUBSPOT_TOKEN="fixture")
class HubSpotTests(TestCase):
    def deal(self, pk):
        return {
            "id": pk,
            "properties": {
                "relay_branch": "east",
                "relay_enquiry_id": "Q1",
                "hubspot_owner_id": None,
            },
        }

    @patch("httpx.Client.post")
    def test_deals(self, post):
        post.return_value.json.side_effect = [
            {"total": 2, "results": [self.deal("1")], "paging": {"next": {"after": "1"}}},
            {"total": 2, "results": [self.deal("2")]},
        ]
        self.assertFalse(lookup("other", "Q1")["complete"])
        post.assert_not_called()
        result = lookup("hs", "Q1")
        self.assertTrue(result["fresh"])
        self.assertEqual([j["job_id"] for j in result["jobs"]], ["1", "2"])
        self.assertEqual(post.call_args.kwargs["json"]["after"], 1)
        self.assertEqual(
            post.call_args.args[0], "https://api.hubapi.com/crm/v3/objects/deals/search"
        )
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer fixture")

    @patch("httpx.Client.post")
    def test_uncertain_results(self, post):
        for page in [
            {"total": 1, "results": []},
            {"total": 0},
            {"total": 1, "results": [{}]},
            {"total": 2, "results": [self.deal("1")] * 2},
        ]:
            post.return_value.json.return_value = page
            self.assertFalse(lookup("hs", "Q1")["complete"])
        post.return_value.json.return_value = {"total": 0, "results": []}
        self.assertTrue(lookup("hs", "Q1")["complete"])
        with self.settings(RELAY_HUBSPOT_TOKEN=""):
            self.assertFalse(lookup("hs", "Q1")["complete"])
