import hmac
import json
import time

from django.test import TestCase, override_settings
from django.utils import timezone

from apps.ingestion.models import Conflict, Delivery, Enquiry
from apps.workspaces.models import Workspace


@override_settings(RELAY_SOURCE_KEYS={"source": "test-key"})
class IntakeTests(TestCase):
    def setUp(self):
        Workspace.objects.create(source="source", name="Primary")
        self.data = dict(
            event_id="d1",
            enquiry_id="e1",
            schema_version=1,
            branch="east",
            attempt="submitted",
            submitted_at=timezone.now().isoformat(),
        )

    def send(self, offset=0, key=b"test-key"):
        stamp = str(int(time.time()) + offset)
        body = json.dumps(self.data).encode()
        signature = hmac.new(key, stamp.encode() + b"." + body, "sha256").hexdigest()
        return self.client.post(
            "/api/v1/events/source",
            body,
            content_type="application/json",
            headers={"X-Relay-Time": stamp, "X-Relay-Signature": signature},
        )

    def test_idempotent_and_quarantined(self):
        self.assertEqual(self.send().status_code, 201)
        self.assertEqual(self.send().status_code, 200)
        self.data["branch"] = "west"
        self.assertEqual(self.send().status_code, 409)
        self.assertEqual(Conflict.objects.count(), 1)
        self.assertEqual(Delivery.objects.count(), 1)
        self.assertEqual(Enquiry.objects.get().branch, "east")

    def test_subsequent_attempt(self):
        self.send()
        self.data.update(event_id="d2", attempt="timeout")
        self.assertEqual(self.send().status_code, 201)
        self.assertEqual(Enquiry.objects.get().deliveries.count(), 2)

    def test_auth_and_schema(self):
        self.assertEqual(self.send(-400).status_code, 403)
        self.assertEqual(self.send(key=b"bad").status_code, 403)
        self.data["schema_version"] = 2
        self.assertEqual(self.send().status_code, 400)
        self.assertFalse(Enquiry.objects.exists())
