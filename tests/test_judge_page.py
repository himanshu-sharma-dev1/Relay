"""Check that the standalone replay displays the current results of the public verifier."""

import json
from unittest import TestCase

from scripts.judge_page import END, PAGE, START, render


class JudgePageTests(TestCase):
    def test_committed_replay_matches_the_python_verifier(self):
        html = PAGE.read_text(encoding="utf-8")
        self.assertEqual(render(html), html, "Review the captures, then run scripts/judge_page.py.")
        data = json.loads(html.split(START)[1].split(END)[0])
        # Labels, source links and the guided navigation use this order.
        self.assertEqual(
            [(row["lesson"], row["run"]) for row in data],
            [
                ("invoice", "First run"),
                ("invoice", "Retry"),
                ("support", "First run"),
                ("devops", "First run"),
                ("devops", "Retry 1"),
                ("devops", "Retry 2"),
                ("connect", "Python SDK"),
                ("connect", "n8n CLI"),
                ("connect", "n8n editor"),
            ],
        )
        self.assertEqual(sum(item["score"] is None for item in data), 3)
        support = next(item for item in data if item["lesson"] == "support")
        self.assertEqual(support["score"], 5)
        self.assertTrue(all(support["checks"].values()))
        self.assertFalse(support["wrong"]["checks"]["Route matches policy"])
        self.assertEqual([v["name"] for v in data if "wrong" in v], ["Support"])

    def test_corrupt_snapshot_is_detected_and_can_be_rebuilt(self):
        original = PAGE.read_text(encoding="utf-8")
        left, tail = original.split(START)
        _, right = tail.split(END, 1)
        self.assertEqual(render(left + START + "[]" + END + right), original)
        for broken in [left, original + START, left + END + START]:
            with self.assertRaises(ValueError):
                render(broken)
