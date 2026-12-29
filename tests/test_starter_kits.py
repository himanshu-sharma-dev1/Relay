import io
import json
import zipfile
from pathlib import Path

from django.test import Client, override_settings

from apps.workspaces.models import Workspace

from .test_studio_agents import ROOT, PersonalCase


class StarterKitTests(PersonalCase):
    def setUp(self):
        super().setUp()
        self.app = self.ws.client_apps.create(name="Internal name", environment="staging")
        self.endpoint = ROOT + "developer/starter"

    def download(self, kind):
        response = self.client.get(self.endpoint, {"application": self.app.pk, "language": kind})
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response["Cache-Control"])
        self.assertEqual(response["Content-Type"], "application/zip")
        self.assertIn("attachment", response["Content-Disposition"])
        with zipfile.ZipFile(io.BytesIO(response.content)) as files:
            self.assertIsNone(files.testzip())
            return {name: files.read(name) for name in files.namelist()}

    def test_archive_is_specific_and_contains_only_distributable_sources(self):
        for lang, entry, client in [
            ("python", "start.py", "relay_sdk/client.py"),
            ("node", "start.mjs", "index.mjs"),
        ]:
            values = self.download(lang)
            self.assertTrue({entry, client, "README.md", "relay.json"} <= values.keys())
            self.assertEqual(
                json.loads(values["relay.json"]),
                {"version": 1, "application": self.app.pk, "port": 1654, "practice": False},
            )
            for path, content in values.items():
                self.assertFalse(Path(path).is_absolute() or ".." in Path(path).parts)
                self.assertFalse(path.endswith((".pyc", ".sqlite3", ".env", ".key")))
                self.assertNotIn(self.app.name.encode(), content)
                self.assertNotIn(b"RELAY_GEMINI_KEY", content)
                self.assertNotIn(b"DJANGO_SECRET_KEY", content)
            if lang == "python":
                for name, content in values.items():
                    if name.endswith(".py"):
                        compile(content, name, "exec")

    @override_settings(RELAY_EXAMPLES=True)
    def test_practice_packages_are_explicit(self):
        manifest = json.loads(self.download("node")["relay.json"])
        self.assertEqual(manifest["port"], 1655)
        self.assertTrue(manifest["practice"])

    def test_no_arbitrary_paths_or_cross_workspace_exports(self):
        other = Workspace.objects.create(source="elsewhere", name="Remote").client_apps.create(
            name="Remote", environment="test"
        )
        base = {"application": self.app.pk, "language": "python"}
        self.assertEqual(
            self.client.get(self.endpoint, {**base, "application": other.pk}).status_code, 404
        )
        for value in [
            {},
            {"application": "unknown", "language": "python"},
            {**base, "language": "../.env"},
            {**base, "application": 2**64},
        ]:
            self.assertEqual(self.client.get(self.endpoint, value).status_code, 400)
        stranger = Client(HTTP_HOST="127.0.0.1")
        self.assertEqual(stranger.get(self.endpoint, base).status_code, 403)
        with override_settings(DEMO=True):
            self.assertEqual(self.client.get(self.endpoint, base).status_code, 403)
