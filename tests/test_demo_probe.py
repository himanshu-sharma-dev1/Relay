import json
from contextlib import redirect_stdout
from io import StringIO
from unittest import TestCase
from unittest.mock import patch

from scripts import demo_probe


class DemoProbeTests(TestCase):
    def test_preview_does_not_start_the_private_profile(self):
        output = StringIO()
        with (
            patch("sys.argv", ["demo_probe"]),
            patch.object(demo_probe.live, "configure") as start,
            redirect_stdout(output),
        ):
            demo_probe.main()
        start.assert_not_called()
        cases = json.loads(output.getvalue())
        self.assertEqual(set(cases), {"invoice", "support", "devops"})
        self.assertIn("275.00", cases["invoice"]["text"])
        self.assertIn("refund", cases["support"]["text"])
        self.assertEqual(cases["devops"]["jobs"][0]["failed_steps"], [3])

    def test_hold_and_judge_outage_are_different_results(self):
        def reply(judge):
            yield {"state": "started", "label": "Judge"}
            yield {"state": "complete", "label": "Judge", "error": None if judge else "503"}
            return "fixture", {"passed": False, "checks": {"sum": False}, "judge": judge}

        for judge in ({"score": 5}, None):
            with patch("apps.projects.runtime.stages", return_value=reply(judge)):
                result = demo_probe.run("invoice", demo_probe.cases()["invoice"])
            self.assertFalse(result["passed"])
            self.assertEqual(result["judge"], judge)
            self.assertEqual(result["trace"][0]["error"], None if judge else "503")

    def test_hosted_run_explains_how_to_initialize_an_empty_profile(self):
        from django.db import OperationalError

        with (
            patch("sys.argv", ["demo_probe", "--hosted", "--case", "invoice"]),
            patch.object(demo_probe.live, "configure"),
            patch("apps.investigations.providers.configured") as provider,
            patch("apps.projects.observe.budget", side_effect=OperationalError("no table")),
            patch.object(demo_probe, "run") as ask,
        ):
            provider.return_value.key = "fixture"
            with self.assertRaisesRegex(SystemExit, "scripts/live.py --open"):
                demo_probe.main()
        ask.assert_not_called()
