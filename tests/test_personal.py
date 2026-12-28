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
            "/accounts/pair/", {"ticket": self.code}, HTTP_HOST="127.0.0.1:8767", **kwargs
        )

    def test_only_once_in_loopback_profile(self):
        self.assertEqual(self.pair(REMOTE_ADDR="192.0.2.5").status_code, 404)
        self.assertEqual(self.pair().status_code, 200)
        self.assertEqual(int(self.client.session["_auth_user_id"]), self.user.pk)
        self.assertEqual(self.pair().status_code, 403)
        self.user.refresh_from_db()
        self.code = ticket(self.user)
        self.assertEqual(self.pair().status_code, 200)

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
