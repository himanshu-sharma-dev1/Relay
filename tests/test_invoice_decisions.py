"""Expected decisions are literal, reviewable labels. No provider or judge is needed."""

import json
from pathlib import Path
from unittest import TestCase

from apps.projects.contracts import suggested_checks, verify_output

ROOT = Path(__file__).resolve().parents[1]


class InvoiceDecisions(TestCase):
    def test_labeled_decisions(self):
        rows = json.loads((ROOT / "examples/invoice_cases.json").read_text(encoding="utf-8"))
        self.assertEqual(len(set(row["id"] for row in rows)), len(rows))
        self.assertEqual([row["expect"] for row in rows].count("review"), 7)
        self.assertEqual([row["expect"] for row in rows].count("hold"), 13)
        for row in rows:
            with self.subTest(case=row["id"]):
                _, checks = verify_output("invoice", {"text": row["source"]}, row["output"])
                actual = "review" if all(checks.values()) else "hold"
                self.assertEqual(actual, row["expect"], row["why"])

    def test_perfect_score_example_matches_the_original_capture(self):
        case = json.loads((ROOT / "examples/invoice_cases.json").read_text(encoding="utf-8"))[0]
        capture = json.loads(
            (ROOT / "docs/demos/evidence/invoice.json").read_text(encoding="utf-8")
        )
        self.assertEqual(case["source"], capture["source"]["text"])
        self.assertEqual(case["output"], capture["output"])
        self.assertEqual(capture["judge"]["score"], 5)
        self.assertEqual(case["expect"], "hold")

    def test_suggested_dataset_label_cannot_discard_an_explicit_currency(self):
        for key in ("Subtotal", "Tax", "Total"):
            with self.subTest(field=key):
                source = "Invoice T-9\nCurrency USD\nSubtotal 5\nTax 1\nTotal 6"
                text = source.replace(key + " ", key + " EUR ")
                _, eligible = suggested_checks("invoice", {"text": text})
                self.assertFalse(eligible)

    def test_an_empty_or_partly_readable_duplicate_is_ambiguous(self):
        source = "Invoice R-1\nCurrency USD\nSubtotal 5\nTax 1\nTotal 6"
        for extra in (
            "Subtotal:",
            "Total $6.00 due",
            "Tax	?",
            "Currency USD (est.)",
            "Invoice:",
        ):
            with self.subTest(extra=extra):
                _, eligible = suggested_checks("invoice", {"text": source + "\n" + extra})
                self.assertFalse(eligible)
