from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from apps.workspaces.personal import ACTOR, ticket


@override_settings(RELAY_PERSONAL=True, DEMO=False, ALLOWED_HOSTS=["127.0.0.1", "testserver"])
class PairTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(ACTOR, password=None)
        self.code = ticket(self.user)

    def pair(self, **kwargs):
        return self.client.post(
            "/accounts/pair/", {"ticket": self.code}, HTTP_HOST="127.0.0.1:1654", **kwargs
        )

    def test_only_once_in_loopback_profile(self):
        self.assertEqual(self.pair(REMOTE_ADDR="192.0.2.5").status_code, 404)
        self.assertEqual(self.pair().status_code, 200)
        self.assertEqual(int(self.client.session["_auth_user_id"]), self.user.pk)
        self.assertEqual(self.pair().status_code, 403)
        self.user.refresh_from_db()
        self.code = ticket(self.user)
        self.assertEqual(self.pair().status_code, 200)

    @override_settings(ALLOWED_HOSTS=["localhost", "127.0.0.1"])
    def test_localhost_opens_the_owner_origin(self):
        request = self.client.get("/?view=projects", HTTP_HOST="localhost:1654")
        self.assertEqual(request.status_code, 302)
        self.assertEqual(request.url, "http://127.0.0.1:1654/?view=projects")

    def test_reject_expired_and_modified_token(self):
        with patch("django.core.signing.time.time", return_value=4102444800):
            self.assertEqual(self.pair().status_code, 403)
        self.code += "x"
        self.assertEqual(self.pair().status_code, 403)
        self.assertNotIn("_auth_user_id", self.client.session)

    @override_settings(RELAY_PERSONAL=False)
    def test_disabled_on_standard_deployment(self):
        self.assertEqual(self.pair().status_code, 404)

    def test_privileged_accounts_cannot_be_paired(self):
        self.user.is_staff = True
        self.user.save()
        self.assertEqual(self.pair().status_code, 403)

    @patch("apps.agents.credentials.check_key")
    def test_configure_gemini_only_after_local_pair_and_success(self, check):
        from pathlib import Path
        from tempfile import TemporaryDirectory

        from apps.investigations.providers import Unavailable, configured
        from apps.workspaces.models import Membership, Workspace

        ws = Workspace.objects.create(source="personal", name="Local")
        Membership.objects.create(workspace=ws, user=self.user, role="manager")

        def configure(key):
            return self.client.post(
                "/api/v1/assistant/gemini",
                {"key": key},
                content_type="application/json",
                HTTP_HOST="127.0.0.1:1654",
            )

        self.assertEqual(configure("blocked").status_code, 403)
        check.assert_not_called()
        self.pair()
        with TemporaryDirectory() as folder, self.settings(BASE_DIR=Path(folder)):
            directory = Path(folder) / ".relay-personal"
            directory.mkdir()
            check.return_value = 19
            response = configure("valid-synthetic-key")
            self.assertEqual(response.status_code, 200)
            self.assertNotIn("valid-synthetic-key", str(response.json()))
            self.assertEqual(configured().name, "Gemini")
            self.assertEqual(configured().key, "valid-synthetic-key")
            self.assertEqual((directory / "gemini.key").stat().st_mode & 0o777, 0o600)
            check.side_effect = Unavailable("Credential rejected")
            self.assertEqual(configure("cannot-replace").status_code, 400)
            self.assertEqual(configured().key, "valid-synthetic-key")
