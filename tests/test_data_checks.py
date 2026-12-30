"""A customer supplies the source, proposed output and optional read-back. No inference."""

from unittest.mock import patch

from django.test import Client

from apps.workspaces.models import Workspace

from .test_studio_agents import ROOT, PersonalCase


class DataCheckTests(PersonalCase):
    reference = {"seat": "12A", "fare_cents": 17900, "checked_in": True}

    def connect(self, name="Flight desk", kind="check", app=None):
        request = {"name": name, "environment": "test"} if app is None else {"application": app}
        issued = self.post("developer", "connect", kind=kind, **request)
        self.assertEqual(issued.status_code, 200, issued.content[:80])
        self.assertEqual(issued.headers["Cache-Control"], "no-store")
        data = issued.json()
        return (
            Client(HTTP_HOST="127.0.0.1", HTTP_AUTHORIZATION="Bearer " + data["secret"]),
            data["application"],
            data["id"],
        )

    def send(self, client, payload, status=200, operation="check"):
        r = client.post(ROOT + "sdk/" + operation, payload, content_type="application/json")
        self.assertEqual(r.status_code, status, r.content[:100])
        return r.json()

    @patch("apps.projects.runtime.structured", side_effect=AssertionError("no provider"))
    def test_catch_hallucinated_fields_and_recover_a_redacted_result(self, model):
        client, app, grant = self.connect()
        self.assertEqual(self.send(client, {}, operation="status")["kind"], "check")
        body = {
            "request_id": "flight1",
            "reference": self.reference,
            "output": {"seat": "4C", "checked_in": 1, "upgrade": True},
        }
        check = self.send(client, body)
        self.assertEqual(check["state"], "hold")
        self.assertEqual(
            check["fields"],
            {"seat": "changed", "fare_cents": "missing", "checked_in": "type", "upgrade": "extra"},
        )
        self.assertEqual(check["application"], app)
        self.assertEqual(self.send(client, body)["id"], check["id"])
        self.assertEqual(self.send(client, {"request_id": "flight1"})["fields"], check["fields"])
        self.send(client, {**body, "output": self.reference}, 409)
        self.send(client, {**body, "observed": self.reference}, 400)
        listing = self.client.get(ROOT + f"developer/checks?application={app}").json()
        self.assertEqual(len(listing["items"]), 1)
        self.assertEqual(listing["items"][0]["id"], check["id"])
        self.assertEqual(self.client.get(ROOT + "developer").json()["clients"][0]["records"], 1)
        record = self.ws.grants.get(id=grant).data_checks.values().get()
        for private in ("12A", "4C", "17900"):
            self.assertNotIn(private, str(record))
            self.assertNotIn(private, str(listing))
        model.assert_not_called()

    def test_preview_uses_the_same_rules_without_creating_keys_or_history(self):
        import json

        def preview(output):
            return self.post(
                "developer", "preview", reference='{"seat":"12A","count":2}', output=output
            )

        result = preview('{"seat":"8G","upgrade":true}')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(
            result.json(),
            {
                "state": "hold",
                "fields": {"seat": "changed", "count": "missing", "upgrade": "extra"},
            },
        )
        self.assertEqual(preview(json.dumps({"count": 2, "seat": "12A"})).json()["state"], "match")
        self.assertEqual(preview('{"count":true}').json()["fields"]["count"], "type")
        for raw in ['["seat"]', '{"seat":"8G","seat":"12A"}', "invalid", "NaN", None]:
            self.assertEqual(preview(raw).status_code, 400)
        self.assertFalse(self.ws.client_apps.exists())
        self.assertFalse(self.ws.grants.exists())
        self.assertEqual(self.client.get(ROOT + "developer/checks").json()["items"], [])
        self.client.logout()
        self.assertIn(preview("{}").status_code, (401, 403))

    def test_app_report_is_distinct_from_a_match_and_cannot_be_replaced(self):
        client, _, _ = self.connect()
        body = {"request_id": "a", "reference": self.reference, "output": self.reference}
        result = self.send(client, body)
        self.assertEqual(result["state"], "match")
        self.assertIsNone(result["observed"])
        self.assertEqual(
            self.send(client, {**body, "observed": self.reference})["state"], "reported_match"
        )
        self.assertEqual(self.send(client, body)["state"], "reported_match")
        self.send(client, {**body, "observed": {}}, 409)
        other = {**body, "request_id": "b", "observed": {**self.reference, "seat": "4C"}}
        mismatch = self.send(client, other)
        self.assertEqual(mismatch["state"], "reported_mismatch")
        self.assertEqual(mismatch["observed"]["seat"], "changed")
        self.assertEqual(mismatch["id"], self.send(client, other)["id"])

    def test_isolate_apps_and_permissions_and_revoke(self):
        client, first, grant = self.connect()
        trace, _, _ = self.connect(kind="ingest", app=first)
        stranger, second, _ = self.connect("Other project")
        body = {"request_id": "f", "reference": self.reference, "output": self.reference}
        self.send(client, body)
        self.send(trace, body, 403)
        self.send(client, {}, 403, "invoke")
        self.send(client, {}, 403, "traces")
        self.send(stranger, {"request_id": "f"}, 404)
        self.assertEqual(
            self.client.get(ROOT + f"developer/checks?application={second}").json()["items"], []
        )
        other_ws = Workspace.objects.create(name="Outside", source="outside")
        other_app = other_ws.client_apps.create(name="Foreign", environment="test")
        self.assertEqual(
            self.client.get(ROOT + f"developer/checks?application={other_app.id}").status_code, 404
        )
        self.assertEqual(
            self.post("developer", "connect", kind="check", application=other_app.id).status_code,
            404,
        )
        self.assertEqual(self.post("developer", "revoke", id=grant).status_code, 200)
        self.send(client, body, 403)
        self.client.logout()
        self.assertIn(self.client.get(ROOT + "developer/checks").status_code, (401, 403))

    def test_validate_shape_and_allow_an_empty_output_to_be_held(self):
        self.assertEqual(
            self.post(
                "developer", "connect", name="None", environment="test", kind="invoke"
            ).status_code,
            400,
        )
        self.assertFalse(self.ws.client_apps.exists())
        client, _, _ = self.connect()
        body = {"request_id": "b", "reference": {"item": "x"}, "output": {}}
        for invalid in [
            {"reference": {}},
            {"reference": []},
            {"observed": []},
            {"output": {"a b": 5}},
            {"reference": {"field": "x" * 70000}},
            {"request_id": "not valid"},
            {"unknown": "s"},
        ]:
            self.send(client, {**body, **invalid}, 400)
        self.assertEqual(self.send(client, body)["state"], "hold")
        self.assertEqual(
            self.send(
                client,
                {
                    "request_id": "nested",
                    "reference": {"data": {"a": [1, 2]}},
                    "output": {"data": {"a": [1, 3]}},
                },
            )["fields"]["data"],
            "changed",
        )

    def test_link_only_a_trace_from_the_same_application(self):
        client, app, _ = self.connect()
        trace, _, _ = self.connect(kind="ingest", app=app)
        stranger, _, _ = self.connect("Other service")
        event = self.send(
            trace,
            {
                "trace_id": "trace-x",
                "name": "Find fare",
                "ms": 2,
                "spans": [{"name": "Search", "kind": "tool", "ms": 1}],
            },
            operation="traces",
        )
        body = {
            "request_id": "lookup",
            "reference": {"seat": "1A"},
            "output": {"seat": "1A"},
            "trace": event["id"],
        }

        def live(query=""):
            return self.client.get(ROOT + "live-traces" + query).json()

        cursor = live()["cursor"]
        saved = self.send(client, body)
        self.assertEqual(saved["trace"], event["id"])
        seen = live(f"?after={cursor}")
        self.assertEqual(seen["items"][0]["check"], {"state": "match", "id": saved["id"]})
        self.send(stranger, body, 404)
        self.send(client, {**body, "observed": {"seat": "2D"}})
        updated = live("?after=" + str(seen["cursor"]))
        self.assertEqual(updated["items"][0]["check"]["state"], "reported_mismatch")
        self.send(client, {**body, "observed": {"seat": "2D"}})
        self.assertNotIn("items", live("?after=" + str(updated["cursor"])))
        self.assertEqual(
            self.client.get(ROOT + "developer").json()["traces"][0]["check"]["id"], saved["id"]
        )
        for n in range(51):
            self.send(client, {**body, "request_id": "next-" + str(n)})
        url = ROOT + f"developer/checks?application={app}"
        self.assertEqual(len(self.client.get(url).json()["items"]), 50)
        pinned = self.client.get(url + "&focus=" + str(saved["id"])).json()["focus"]
        self.assertEqual(pinned["state"], "reported_mismatch")
        self.assertEqual(pinned["id"], saved["id"])
        self.assertNotIn("2D", str(pinned))
        self.assertEqual(self.client.get(url + "&focus=x").status_code, 400)
        self.assertEqual(self.client.get(url + "&focus=99999999999").status_code, 404)
