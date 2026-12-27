from unittest.mock import patch

import httpx
from django.test import SimpleTestCase, override_settings

from apps.connectors.crm import lookup


@override_settings(
    RELAY_SHEETS_SOURCE="book",
    RELAY_SHEETS_ID="Book_01",
    RELAY_SHEETS_CREDENTIALS_FILE="/private/example",
)
class SheetsTests(SimpleTestCase):
    header = ["job_id", "enquiry_id", "branch", "owner"]

    def setUp(self):
        token = patch("apps.connectors.sheets.access_token", return_value="private")
        self.token = token.start()
        self.addCleanup(token.stop)
        get = patch("httpx.Client.get")
        self.get = get.start()
        self.addCleanup(get.stop)

    def response(self, rows, status=200):
        self.get.return_value = httpx.Response(
            status, request=httpx.Request("GET", "https://example.invalid"), json={"values": rows}
        )
        return lookup("book", "K-1")

    def test_unassigned_and_padding(self):
        result = self.response([self.header, ["J1", "K-1", "E"], [], ["J2", "K-2", "W", "other"]])
        self.assertEqual(
            result["jobs"], [{"job_id": "J1", "enquiry_id": "K-1", "branch": "E", "owner": None}]
        )
        self.assertTrue(result["complete"])
        self.assertEqual(
            self.get.call_args.args[0],
            "https://sheets.googleapis.com/v4/spreadsheets/Book_01/values/Jobs!A:D",
        )
        self.assertEqual(self.get.call_args.kwargs["headers"]["Authorization"], "Bearer private")
        self.assertTrue(self.response([self.header])["fresh"])

    def test_invalid_and_unavailable(self):
        for rows in [
            [],
            [["bad"]],
            [self.header, ["invalid"]],
            [self.header, ["id", "K-1", "E"], ["id", "K-2", "W"]],
        ]:
            self.assertFalse(self.response(rows)["complete"])
        for status, reason in [(401, "credentials"), (403, "permissions"), (429, "rate_limited")]:
            self.assertEqual(self.response([self.header], status)["issue"], reason)
        with self.settings(RELAY_SHEETS_ID="not/a/path"):
            self.assertFalse(self.response([self.header])["complete"])

    def test_no_cross_workspace_access(self):
        self.assertFalse(lookup("other", "K-1")["complete"])
        self.token.assert_not_called()
