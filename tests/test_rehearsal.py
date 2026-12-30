"""Practice rehearsals should start fresh without switching the regular instance."""

from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from scripts import showcase


class RehearsalLauncherTests(TestCase):
    def test_rehearsal_uses_disposable_storage_and_pairs_the_browser(self):
        homes = []

        def serve(home, options):
            self.assertTrue(options.open)
            self.assertFalse(options.exercise)
            self.assertNotEqual(home, showcase.HOME)
            self.assertTrue(home.is_dir())
            (home / "synthetic-result").touch()
            homes.append(home)

        with (
            patch("sys.argv", ["showcase.py", "--rehearse"]),
            patch.object(showcase, "configure") as configure,
            patch.object(showcase, "serve", side_effect=serve),
            patch.object(showcase.signal, "signal"),
        ):
            showcase.main()
            showcase.main()
        self.assertEqual(configure.call_count, 2)
        self.assertNotEqual(*homes)
        self.assertFalse(any(Path(home).exists() for home in homes))

    def test_rehearsal_does_not_open_regular_app(self):
        with (
            patch("scripts.live.account", return_value=None),
            patch("apps.workspaces.personal.ticket", return_value="example"),
            patch.object(showcase.webbrowser, "open") as show,
        ):
            showcase.launch(11655)
            show.assert_called_once_with("http://127.0.0.1:11655/accounts/login/#pair=example")
