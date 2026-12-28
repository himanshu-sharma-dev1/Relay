from copy import deepcopy
from unittest.mock import patch

import httpx
from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings

from apps.workspaces.models import Membership, Workspace

URL = "/api/v1/builds"
RUN = {
    "id": 654321,
    "run_number": 18,
    "run_attempt": 1,
    "name": "Release tests",
    "head_sha": "a" * 40,
    "event": "push",
    "head_branch": "main",
    "status": "completed",
    "conclusion": "failure",
    "created_at": "2026-05-01T10:00:02Z",
    "run_started_at": "2026-05-01T10:00:06Z",
    "updated_at": "2026-05-01T10:01:12Z",
    "actor": {"login": "do-not-copy"},
    "display_title": "secret commit body",
    "html_url": "https://evil.invalid/",
    "repository": {"full_name": "orchard/relay"},
}
JOB = {
    "id": 12456,
    "name": "verify",
    "conclusion": "failure",
    "status": "completed",
    "started_at": RUN["run_started_at"],
    "completed_at": RUN["updated_at"],
    "steps": [
        {
            "number": 1,
            "name": "Compile",
            "status": "completed",
            "conclusion": "failure",
            "started_at": RUN["run_started_at"],
            "completed_at": RUN["updated_at"],
        }
    ],
    "runner_name": "sensitive-runner",
}


@override_settings(
    RELAY_ACTIONS_TOKEN="private-credential",
    RELAY_ACTIONS_REPOSITORIES=["orchard/relay"],
    RELAY_ACTIONS_SOURCE="client",
)
class BuildTests(TestCase):
    def setUp(self):
        self.client.post("/api/v1/demo/runs")
        self.requests = []
        self.runs = [deepcopy(RUN)]
        self.code = 200

        def exchange(client, request, **kwargs):
            self.requests.append(request)
            payload = {"total_count": len(self.runs), "workflow_runs": self.runs}
            if request.url.path.endswith("/jobs"):
                payload = {"total_count": 1, "jobs": [JOB]}
            if self.code != 200:
                payload = {"message": "private-credential"}
            return httpx.Response(self.code, request=request, json=payload)

        stub = patch("httpx.Client.send", exchange)
        stub.start()
        self.addCleanup(stub.stop)

    def post(self, op, **extra):
        return self.client.post(URL, {"op": op, **extra}, content_type="application/json")

    def test_import_real_shape_private_fields_removed_and_retry_is_unique(self):
        resp = self.post("connect", repo="orchard/relay")
        self.assertEqual(resp.status_code, 200)
        data = self.client.get(URL).json()
        self.assertEqual(len(data["items"]), 1)
        build = data["items"][0]
        self.assertEqual(build["duration"], 66)
        self.assertEqual(build["queue"], 4)
        self.assertEqual(build["conclusion"], "failure")
        self.assertNotIn("authorization", self.requests[0].headers)
        self.assertEqual(self.requests[0].url.host, "api.github.com")
        self.assertNotIn("do-not-copy", str(data))
        self.assertNotIn("secret commit", str(data))
        self.assertNotIn("evil.invalid", str(data))
        self.post("connect", repo="orchard/relay")
        self.assertEqual(len(self.client.get(URL).json()["items"]), 1)
        info = self.post("inspect", run=build["id"]).json()
        self.assertEqual(info["jobs"][0]["steps"][0]["name"], "Compile")
        self.assertNotIn("sensitive-runner", str(info))
        self.assertTrue(self.requests[-1].url.path.endswith("/runs/654321/attempts/1/jobs"))
        self.assertNotIn("authorization", self.requests[-1].headers)
        self.assertEqual(self.client.get(URL, {"run": build["id"]}).json()["jobs"], info["jobs"])

    def test_bad_repository_or_denied_redirect_cannot_forward_token(self):
        for repo in [
            "../other",
            "https://evil.invalid/a",
            "x/..",
            "a/b?x=y",
            "org/other/repo",
            ["a/b"],
        ]:
            self.assertEqual(self.post("connect", repo=repo).status_code, 400)
        self.assertEqual(len(self.requests), 0)
        for self.code in (301, 403, 404, 429, 503):
            failed = self.post("connect", repo="orchard/relay")
            self.assertEqual(failed.status_code, 502)
            self.assertNotIn("private-credential", failed.content.decode())
        self.assertEqual(self.client.get(URL).json()["items"], [])

    def test_immutable_attempts_stale_data_and_review(self):
        watch = self.post("connect", repo="orchard/relay").json()["watch"]
        build = self.client.get(URL).json()["items"][0]
        self.assertEqual(
            self.post(
                "review",
                run=build["id"],
                version=1,
                note="Investigating missing package",
                state="investigating",
            ).status_code,
            200,
        )
        self.assertEqual(
            self.post(
                "review", run=build["id"], version=1, note="Stale", state="dismissed"
            ).status_code,
            409,
        )
        self.runs[0].update(run_attempt=2, conclusion="success")
        self.assertEqual(self.post("sync", watch=watch).status_code, 200)
        data = self.client.get(URL).json()
        self.assertEqual(len(data["items"]), 2)
        self.assertEqual(data["items"][0]["attempt"], 2)
        self.assertEqual(data["items"][1]["review"], "investigating")
        self.code = 403
        self.assertEqual(self.post("sync", watch=watch).status_code, 502)
        self.assertEqual(len(self.client.get(URL).json()["items"]), 2)
        self.assertTrue(self.client.get(URL).json()["watch"]["error"])

    def test_other_sessions_do_not_see_repository_or_history(self):
        self.post("connect", repo="orchard/relay")
        row = self.client.get(URL).json()["items"][0]
        other = Client()
        other.post("/api/v1/demo/runs")
        self.assertFalse(other.get(URL).json()["items"])
        self.assertEqual(other.get(URL, {"run": row["id"]}).status_code, 404)
        self.assertEqual(
            other.post(
                URL, {"op": "inspect", "run": row["id"]}, content_type="application/json"
            ).status_code,
            404,
        )
        self.assertEqual(len(self.requests), 1)

    @override_settings(DEMO=False)
    def test_only_allowed_repository_for_matching_authenticated_source_uses_managed_token(self):
        ws = Workspace.objects.create(source="client", name="Engineering")
        user = get_user_model().objects.create_user("eve")
        member = Membership.objects.create(user=user, workspace=ws, role="viewer")
        self.client.force_login(user)
        self.assertEqual(self.post("connect", repo="orchard/relay").status_code, 403)
        member.role = "manager"
        member.save()
        self.assertEqual(self.post("connect", repo="orchard/relay").status_code, 200)
        header = self.requests[-1].headers["Authorization"]
        self.assertEqual(header, "Bearer private-credential")
        self.assertNotIn("private-credential", str(self.client.get(URL).json()))
        self.assertEqual(self.post("connect", repo="other/private").status_code, 403)
        self.assertEqual(len(self.requests), 1)
