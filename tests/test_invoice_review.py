"""Review tools use the deployed parser and require no provider or database."""

import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from apps.projects.invoice_review import VERSION, aggregate, evaluate, exercise, metrics, render

ROOT = Path(__file__).resolve().parents[1]


class ReviewExerciseTests(TestCase):
    def test_both_orders_swap_the_aid_and_keep_the_same_items(self):
        rows = evaluate()
        self.assertEqual(
            metrics(rows), {"total": 20, "matched": 20, "false_hold": 0, "false_review": 0}
        )
        a, b = exercise("A"), exercise("B")
        self.assertEqual(len(set(row["id"] for row in a)), 8)
        labels = {row["id"]: row["expect"] for row in rows}
        for x, y in zip(a, b, strict=True):
            self.assertEqual(x["id"], y["id"])
            self.assertNotEqual(x["assisted"], y["assisted"])
        for helped in (True, False):
            selected = [labels[x["id"]] for x in a if x["assisted"] == helped]
            self.assertEqual(selected.count("review"), 2)
            self.assertEqual(selected.count("hold"), 2)

    def test_recalculate_aggregate_from_choices_and_reject_repeated_or_partial_inputs(self):
        trial = {
            "version": VERSION,
            "order": "A",
            "choices": [
                {"id": x["id"], "elapsed_ms": 1000 + n, "decision": "hold"}
                for n, x in enumerate(exercise("A"))
            ],
        }
        stats = aggregate([trial])
        self.assertEqual(stats["manual"]["false_hold"], 2)
        self.assertEqual(stats["assisted"]["median_ms"], 1005.5)
        self.assertEqual(stats["orders"], {"A": 1, "B": 0})
        for broken in ([], [trial, trial], [dict(trial, choices=[])], [dict(trial, version=2)]):
            with self.assertRaises(ValueError):
                aggregate(broken)
        trial["choices"][0]["elapsed_ms"] = True
        with self.assertRaises(ValueError):
            aggregate([trial])

    def test_report_never_carries_the_judgment_over_to_a_different_answer(self):
        rows = evaluate()
        rows[0]["output"]["total"] = 22500
        rows[0]["why"] = "</script><b>sample</b>"
        with patch("apps.projects.invoice_review.evaluate", return_value=rows):
            page = render()
        self.assertNotIn('"captured":', page)
        self.assertNotIn(rows[0]["why"], page)

    def test_cli_runs_without_site_packages_and_never_prints_custom_values(self):
        def check(*args):
            return subprocess.run(
                [sys.executable, "-IS", str(ROOT / "scripts/check_invoices.py"), *args],
                capture_output=True,
                text=True,
                timeout=10,
            )

        self.assertEqual(check().returncode, 0)
        with TemporaryDirectory() as base:
            source = Path(base) / "source.txt"
            answer = Path(base) / "answer.json"
            case = evaluate()[2]
            source.write_text(case["source"], encoding="utf-8")
            answer.write_text(json.dumps(case["output"]), encoding="utf-8")
            ok = check("--check", source, answer)
            self.assertEqual(ok.returncode, 0)
            self.assertNotIn(case["output"]["invoice"], ok.stdout)
            answer.write_text(json.dumps({**case["output"], "total": 20000}), encoding="utf-8")
            self.assertEqual(check("--check", source, answer).returncode, 1)
            answer.write_text('{"total": 1, "total": 2}', encoding="utf-8")
            self.assertEqual(check("--check", source, answer).returncode, 2)
