"""Challenge a hypothetical score-only gate with the nine public captures, offline."""

from unittest import TestCase

from apps.projects.demo_evidence import LESSONS, evaluate, recordings


def captures():
    for lesson in LESSONS:
        for name, record in recordings(lesson):
            yield lesson, name, record


class JudgeBoundaryTests(TestCase):
    def test_perfect_score_gate_disagrees_in_both_directions(self):
        # A missing judge abstains. The field result is a comparator, not a human label.
        rows = {}
        for lesson, name, record in captures():
            judge = record["judge"]
            gate = None if judge is None else judge["score"] == 5
            fields = evaluate(name, record)["passed"]
            rows[lesson, name] = (gate, fields)

        self.assertEqual(len(rows), 9)
        self.assertEqual(
            {case: pair for case, pair in rows.items() if pair[0] != pair[1]},
            {
                ("invoice", "Retry"): (True, False),
                ("connect", "Python SDK"): (False, True),
                ("invoice", "First run"): (None, False),
                ("devops", "First run"): (None, True),
                ("devops", "Retry 1"): (None, True),
            },
        )

    def test_replacing_the_judge_leaves_every_field_check_unchanged(self):
        for lesson, name, record in captures():
            original = evaluate(name, record)
            for score in (None, 1, 5):
                with self.subTest(lesson=lesson, run=name, score=score):
                    judge = None if score is None else {"score": score, "reason": "Test control"}
                    replay = evaluate(name, {**record, "judge": judge})
                    self.assertEqual(replay["judge"], judge)
                    self.assertEqual(replay["checks"], original["checks"])
                    self.assertEqual(replay["passed"], original["passed"])

    def test_wrong_route_fails_even_with_the_original_perfect_score(self):
        ((name, record),) = recordings("support")
        self.assertEqual(record["judge"]["score"], 5)
        self.assertTrue(evaluate(name, record)["passed"])
        wrong = {**record["output"], "category": "general"}
        result = evaluate(name, {**record, "output": wrong})
        self.assertFalse(result["checks"]["Route matches policy"])
        self.assertFalse(result["passed"])
        self.assertFalse(result["matches_recording"])
