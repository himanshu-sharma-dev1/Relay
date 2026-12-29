from unittest.mock import patch

from django.test import Client

from apps.workspaces.models import Workspace

from .test_studio_agents import ROOT, PersonalCase


class ApplicationTests(PersonalCase):
    def application(self, env="development"):
        result = self.post("developer", "application", name="Parcel", environment=env)
        self.assertEqual(result.status_code, 200, result.content[:120])
        return result.json()["id"]

    def connect(self, app, **options):
        result = self.post("developer", "issue", application=app, name="local", **options)
        self.assertEqual(result.status_code, 200)
        return Client(HTTP_HOST="127.0.0.1", HTTP_AUTHORIZATION="Bearer " + result.json()["secret"])

    def send(self, client, operation, **payload):
        return client.post(ROOT + "sdk/" + operation, payload, content_type="application/json")

    def timeline(self, **params):
        result = self.client.get(ROOT + "live-traces", params)
        self.assertEqual(result.status_code, 200, result.content[:150])
        return result.json()

    @patch("apps.projects.runtime.structured")
    def test_explicit_link_preserves_original_receipt_and_app_isolation(self, model):
        dev, prod = self.application(), self.application("production")
        rev = self.make_agent()
        self.post("registry", "publish", revision=rev["id"])
        invoke = self.connect(dev, kind="invoke", revision=rev["id"])
        report = self.connect(dev, kind="ingest")
        foreign = self.connect(prod, kind="ingest")
        model.return_value = ({"answer": "Yes", "team": "Support", "citation": ""}, {})
        self.send(report, "status")
        message = dict(text="Help", request_id="same", correlation_id="cart-1", session_id="day-1")
        receipt = self.send(invoke, "invoke", **message).json()
        self.assertEqual(self.send(invoke, "invoke", **message).json(), receipt)
        self.assertEqual(
            self.send(invoke, "invoke", **{**message, "session_id": "new"}).status_code, 409
        )
        self.send(invoke, "receipt", request_id="same")
        trace = dict(
            trace_id="t",
            name="Parcel",
            session_id="day-1",
            correlation_id="cart-1",
            invocation=receipt["invocation"],
            ms=16,
            spans=[
                {"name": "Call", "kind": "http", "status": 200, "ms": 16},
                {
                    "name": "Model",
                    "kind": "model",
                    "model": "sample",
                    "input": 10,
                    "output": 3,
                    "parent": 0,
                    "ms": 12,
                    "first_token_ms": 4,
                    "cached": 2,
                    "reasoning": 1,
                },
            ],
        )
        self.assertEqual(self.send(foreign, "traces", **trace).status_code, 400)
        self.assertEqual(
            self.send(report, "traces", **{**trace, "correlation_id": "wrong"}).status_code, 400
        )
        self.assertEqual(self.send(report, "traces", **trace).status_code, 200)
        data = self.timeline(application=dev, session="day-1", model="sample", task="assistant")
        self.assertEqual(data["total"], 1)
        self.assertEqual(data["items"][0]["run"], receipt["run_id"])
        self.assertEqual(data["items"][0]["reads"], 1)
        self.assertEqual(data["items"][0]["spans"][1]["first_token_ms"], 4)
        self.assertEqual(self.timeline(after=data["cursor"])["changes"], 0)
        self.assertEqual(self.timeline(environment="production")["total"], 0)
        self.assertEqual(model.call_count, 1)
        apps = self.client.get(ROOT + "developer").json()["applications"]
        linked = next(a for a in apps if a["id"] == dev)
        for k in ("checked", "first_request", "first_trace", "first_read"):
            self.assertTrue(linked[k])
        self.assertNotIn("Help", str(data))

    def test_only_link_an_unassigned_grant_once_and_filter_before_limits(self):
        client = self.connect(None, kind="ingest")
        self.send(
            client, "traces", trace_id="t", name="Read", ms=3, spans=[{"name": "Find", "ms": 3}]
        )
        app = self.application()
        grant = self.ws.grants.get()
        other = Workspace.objects.create(source="peer", name="Peer")
        hidden = other.client_apps.create(name="Invisible", environment="production")
        self.assertEqual(
            self.post("developer", "assign", id=grant.pk, application=hidden.pk).status_code, 404
        )
        self.assertEqual(
            self.post("developer", "assign", id=grant.pk, application=app).status_code, 200
        )
        self.assertEqual(
            self.post(
                "developer", "assign", id=grant.pk, application=self.application("test")
            ).status_code,
            400,
        )
        cursor = self.timeline()["cursor"]
        self.send(
            client,
            "traces",
            trace_id="t2",
            name="Fail",
            ms=3,
            spans=[{"name": "tool", "kind": "tool", "failed": True, "ms": 3}],
        )
        self.assertEqual(self.timeline(after=cursor)["changes"], 1)
        self.assertEqual(self.timeline(application=app, status="failed")["total"], 1)
        self.assertEqual(self.timeline(application=app, status="complete")["total"], 1)
        self.assertNotIn("Invisible", str(self.timeline()))
        self.assertEqual(self.client.get(ROOT + "live-traces?after=no").status_code, 400)
        self.assertEqual(
            self.post(
                "developer", "application", name="Parcel", environment="development"
            ).status_code,
            400,
        )
