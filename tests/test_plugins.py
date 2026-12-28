import json
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import skipUnless
from unittest.mock import patch

import httpx
from django.db import connection
from django.test import SimpleTestCase, TransactionTestCase, override_settings
from django.utils import timezone
from psycopg.conninfo import make_conninfo

from apps.connectors.crm import adapter_name, lookup
from apps.connectors.sdk import Connector, ReadResult


def response(data, *, code=200, headers=None):
    return httpx.Response(
        code, json=data, headers=headers, request=httpx.Request("GET", "https://provider.invalid")
    )


def broken(request):
    raise RuntimeError("Do not expose provider details")


bad = Connector(name="Test reader", read=broken)
future = Connector(name="Test reader", read=broken, version=2)


def job(key="X"):
    return {"job_id": "1", "enquiry_id": key, "owner": None, "branch": "east"}


def fixture(q):
    return ReadResult(jobs=[job(q.key)], as_of=timezone.now(), complete=True)


sample = Connector(name="Test reader", read=fixture)


@override_settings(
    RELAY_AIRTABLE_SOURCE="base",
    RELAY_AIRTABLE_TOKEN="synthetic",
    RELAY_AIRTABLE_BASE="appTest",
    RELAY_AIRTABLE_TABLE="tblJobs",
    RELAY_GITHUB_SOURCE="gh",
    RELAY_GITHUB_REPOSITORY="example/issues",
    RELAY_GITHUB_TOKEN="synthetic",
    RELAY_CONNECTOR_PLUGINS={
        "file": "examples.local_feed.connector",
        "case": "tests.test_plugins.sample",
        "bad": "tests.test_plugins.bad",
        "future": "tests.test_plugins.future",
    },
)
class PluginTests(SimpleTestCase):
    @patch("httpx.Client.get")
    def test_airtable_all_pages_filter_and_mask(self, get):
        rec = {"id": "rec1", "fields": {"enquiry_id": "X", "branch": "east", "notes": "private"}}
        get.side_effect = [
            response({"records": [rec], "offset": "next"}),
            response({"records": []}),
        ]
        result = lookup("base", "X")
        self.assertTrue(result["complete"])
        self.assertEqual(result["jobs"], [{**job(), "job_id": "rec1"}])
        self.assertEqual(get.call_args.kwargs["params"]["offset"], "next")
        self.assertNotIn("synthetic", str(get.call_args.args))
        self.assertEqual(lookup("base", "'unsafe'")["issue"], "invalid")
        self.assertEqual(get.call_count, 2)

    @patch("httpx.Client.get")
    def test_partial_provider_results_cannot_prove_absence(self, get):
        get.return_value = response({"records": [], "offset": "again"})
        self.assertFalse(lookup("base", "X")["complete"])
        get.return_value = response({"message": "sensitive"}, code=429)
        self.assertEqual(lookup("base", "X")["issue"], "rate_limited")
        get.return_value = response(
            {"records": [{"id": "1", "fields": {"enquiry_id": "Y", "branch": "east"}}]}
        )
        self.assertEqual(lookup("base", "X")["issue"], "invalid")

    @patch("httpx.Client.get")
    def test_issue_labels_pagination_no_redirects(self, get):
        issue = {
            "number": 10,
            "labels": [{"name": "relay:X"}, {"name": "branch:east"}],
            "assignee": {"login": "operator"},
        }
        get.side_effect = [
            response(
                [dict(issue, pull_request={})],
                headers={"Link": '<https://untrusted.invalid/jobs?page=2>; rel="next"'},
            ),
            response([issue]),
        ]
        result = lookup("gh", "X")
        self.assertEqual(result["jobs"], [{**job(), "job_id": "10", "owner": "operator"}])
        self.assertEqual(
            get.call_args.args[0], "https://api.github.com/repos/example/issues/issues"
        )
        self.assertEqual(get.call_args.kwargs["params"]["page"], 2)
        self.assertEqual(get.call_args.kwargs["params"]["state"], "all")

    @patch("httpx.Client.get")
    def test_issue_ambiguity_and_missing_permissions(self, get):
        get.return_value = response(
            [{"number": 2, "assignee": None, "labels": [{"name": "relay:X"}]}]
        )
        self.assertFalse(lookup("gh", "X")["fresh"])
        get.return_value = response({}, code=403)
        self.assertEqual(lookup("gh", "X")["issue"], "permissions")
        with self.settings(RELAY_GITHUB_TOKEN=""):
            self.assertEqual(lookup("gh", "X")["issue"], "credentials")
        with self.settings(RELAY_GITHUB_REPOSITORY="../other"):
            self.assertFalse(lookup("gh", "X")["complete"])

    def test_server_installed_sdk_policies(self):
        self.assertEqual(adapter_name("case"), "Test reader")
        self.assertEqual(lookup("case", "X")["jobs"], [job()])
        self.assertEqual(lookup("bad", "X")["issue"], "plugin")
        self.assertEqual(lookup("future", "X")["issue"], "configuration")
        with self.settings(RELAY_CONNECTOR_PLUGINS={"gh": "tests.test_plugins.sample"}):
            self.assertEqual(lookup("gh", "X")["issue"], "configuration")
        with self.settings(RELAY_CONNECTOR_PLUGINS={"none": "missing.module.reader"}):
            self.assertEqual(lookup("none", "X")["issue"], "configuration")

    def test_contract_fails_closed(self):
        for values in [
            dict(jobs=[job("other")]),
            dict(jobs=[{}]),
            dict(complete=False),
            dict(as_of=timezone.now() - timedelta(minutes=3)),
            dict(as_of=timezone.now() + timedelta(minutes=3)),
            dict(jobs=[job()] * 1001),
        ]:

            def read(q, values=values):
                return ReadResult(
                    **{"jobs": [job()], "as_of": timezone.now(), "complete": True, **values}
                )

            with patch("tests.test_plugins.sample", Connector(name="Example", read=read)):
                result = lookup("case", "X")
                self.assertFalse(result["complete"])
                self.assertFalse(result["jobs"])

    def test_real_json_feed(self):
        with TemporaryDirectory() as folder:
            file = Path(folder) / "feed.json"
            with patch.dict("os.environ", RELAY_FEED_PATH=str(file)):
                data = {
                    "as_of": timezone.now().isoformat(),
                    "complete": True,
                    "jobs": [job(), job("other")],
                }
                file.write_text(json.dumps(data))
                self.assertEqual(lookup("file", "X")["jobs"], [job()])
                self.assertEqual(lookup("file", "Z")["jobs"], [])
                file.write_text(json.dumps(dict(data, complete=False)))
                self.assertEqual(lookup("file", "X")["issue"], "incomplete")
                file.write_text(json.dumps(dict(data, as_of="2010-02-03T00:00:00Z")))
                self.assertEqual(lookup("file", "X")["issue"], "stale")

    @override_settings(
        RELAY_POSTGRES_SOURCE="db", RELAY_POSTGRES_DSN="host=localhost dbname=example"
    )
    @patch("psycopg.connect")
    def test_database_view_is_read_only_and_scoped(self, connect):
        conn = connect.return_value.__enter__.return_value
        conn.execute.return_value.fetchall.return_value = [job()]
        self.assertEqual(lookup("db", "X")["jobs"], [job()])
        self.assertTrue(conn.read_only)
        self.assertIn("public.relay_jobs", conn.execute.call_args.args[0])
        self.assertEqual(conn.execute.call_args.args[1], ("db", "X"))
        conn.execute.return_value.fetchall.return_value = [job("wrong")]
        self.assertFalse(lookup("db", "X")["complete"])


@skipUnless(connection.vendor == "postgresql", "Requires the disposable PostgreSQL test DB")
class DatabaseReaderTests(TransactionTestCase):
    def test_scoped_native_view(self):
        with connection.cursor() as cur:
            cur.execute("""
                CREATE VIEW public.relay_jobs AS SELECT * FROM (VALUES
                    ('office','record-a','T-1','east','operator'),
                    ('other','record-b','T-1','west',NULL),
                    ('office','record-c','T-2','east',NULL)
                ) AS r(source,job_id,enquiry_id,branch,owner)
            """)
        try:
            db = connection.settings_dict
            dsn = make_conninfo(
                dbname=db["NAME"],
                host=db["HOST"],
                user=db["USER"],
                password=db["PASSWORD"],
                port=str(db["PORT"]),
            )
            with self.settings(RELAY_POSTGRES_SOURCE="office", RELAY_POSTGRES_DSN=dsn):
                read = lookup("office", "T-1")
                self.assertTrue(read["complete"])
                self.assertEqual([row["job_id"] for row in read["jobs"]], ["record-a"])
                self.assertEqual(lookup("office", "T-3")["jobs"], [])
        finally:
            with connection.cursor() as cur:
                cur.execute("DROP VIEW public.relay_jobs")
