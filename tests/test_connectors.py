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
