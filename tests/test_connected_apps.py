import json
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.test import SimpleTestCase

from examples.connected import public_builds
from examples.connected.fixtures import imported
from examples.connected.store import Store, accept, change, create, request_id


class AppStoreTests(SimpleTestCase):
    def test_only_one_approved_draft_per_source_revision(self):
        ticket = create("FD-1", "Double charge", "Charged twice")
        ticket["result"] = {"run_id": 2, "passed": True, "output": {"team": "Billing"}}
        receipt = {
            "kind": "support",
            "version": 1,
            "request_id": request_id("support", ticket),
            "run_id": 2,
            "source_id": "FD-1",
            "output": {"team": "Billing"},
            "decision": "approved",
        }
        for field, value in {
            "source_id": "FD-2",
            "kind": "invoice",
            "version": 2,
            "request_id": "someone-else",
            "output": {"team": "Dispatch"},
            "run_id": 1,
            "decision": "",
        }.items():
            with self.subTest(field=field), self.assertRaises(ValueError):
                accept("support", ticket, {"receipt": {**receipt, field: value}})
        self.assertIsNone(ticket["receipt"])
        accept("support", ticket, {"receipt": receipt})
        previous = deepcopy(ticket)
        accept("support", ticket, {"receipt": receipt})
        self.assertEqual(ticket, previous)
        change(ticket, "Charged twice yesterday")
        self.assertEqual(ticket["past"][0]["receipt"], receipt)
        self.assertIsNone(ticket["receipt"])
        self.assertIsNone(ticket["result"])
        with self.assertRaises(ValueError):
            accept("support", ticket, {"receipt": receipt})

    def test_overlapping_edits_and_different_attempts_do_not_replace_evidence(self):
        with TemporaryDirectory() as directory:
            store = Store(Path(directory) / "test.sqlite3")
            initial = store.add("Request", "First", key="FD-1")
            revised = deepcopy(initial)
            change(revised, "Corrected")
            store.update(initial, revised)
            with self.assertRaises(ValueError):
                store.update(initial, initial)
            self.assertEqual(store.add("Request", "First", key="FD-1"), revised)
            store.add("Build", "First", key="local-1-1", meta={"attempt": 1})
            with self.assertRaises(ValueError):
                store.add("Build", "Changed", key="local-1-1", meta={"attempt": 1})
            self.assertEqual(store.get("local-1-1")["text"], "First")


class AttemptTests(SimpleTestCase):
    def setUp(self):
        self.job = {"result": "failure", "steps": ["success", "failure"]}
        self.data = {
            "format": "relay.build/1",
            "number": 37,
            "attempt": 2,
            "sha": "cd1234567890",
            "result": "failure",
            "jobs": [self.job],
        }

    def test_only_ordered_step_results_are_forwarded(self):
        key, _, text, meta = imported(self.data)
        self.assertEqual(key, "local-37-2-cd1234567890")
        self.assertEqual(
            json.loads(text),
            {
                "result": "failure",
                "jobs": [{"number": 1, "result": "failure", "failed_steps": [2]}],
            },
        )
        self.assertNotIn(self.data["sha"], text)
        self.assertEqual(meta["jobs"][0]["steps"][1]["name"], "Step 2")
        for altered in [
            {"number": True},
            {"attempt": 0},
            {"sha": "abcdefg"},
            {"logs": "raw"},
            {"result": "untrusted"},
            {"jobs": [{**self.job, "name": "raw"}]},
            {"jobs": [{"result": "failure", "steps": ["success"] * 101}]},
            {"jobs": [self.job] * 33},
            {"jobs": [None]},
        ]:
            with self.subTest(change=altered), self.assertRaises(ValueError):
                imported({**self.data, **altered})

    @patch.object(public_builds, "PUBLIC_REPO", "team/ci")
    @patch.object(public_builds, "fetch")
    def test_public_reader_pins_repository_attempt_and_keeps_identifiers_out_of_ai(self, fetch):
        run = {
            "id": 300,
            "name": "Build package",
            "head_sha": "1" * 40,
            "head_branch": "main",
            "run_number": 31,
            "run_attempt": 2,
            "repository": {"full_name": "team/ci"},
            "conclusion": "failure",
        }
        fetch.side_effect = [
            {"workflow_runs": [{**run, "repository": {"full_name": "other/repo"}, "id": 234}, run]},
            {
                "total_count": 1,
                "jobs": [
                    {
                        "name": "build",
                        "conclusion": "failure",
                        "steps": [{"name": "Run command", "conclusion": "failure"}],
                    }
                ],
            },
        ]
        [(key, _, text, meta)] = public_builds.snapshots()
        self.assertEqual(key, "gh-300-2")
        self.assertEqual(fetch.call_args.args[1], "runs/300/attempts/2/jobs?per_page=32")
        self.assertEqual(meta["jobs"][0]["steps"][0]["name"], "Unnamed step")
        self.assertNotIn("Build package", text)
        self.assertNotIn("team/ci", text)
        self.assertEqual(json.loads(text)["jobs"][0]["failed_steps"], [1])
