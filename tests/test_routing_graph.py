"""The Support client runs a real local graph without invoking a language model."""

from unittest.mock import Mock, patch

from django.test import SimpleTestCase

from clients.python.relay_sdk import Client
from clients.python.relay_sdk.langchain import RelayCallback
from examples.connected import routing
from examples.connected.store import change, create


class RoutingTests(SimpleTestCase):
    def test_tool_and_route_spans_exclude_input_and_lookup_values(self):
        client = Client("fixture")
        client.submit = Mock(return_value={"id": 811})
        with client.trace("Routing graph", session_id="FD-104") as trace:
            result = routing.run("Personal words. The damaged parcel PKG-104", RelayCallback(trace))
        self.assertEqual(result["team"], "Dispatch")
        self.assertEqual(result["parcel"], "In transit")
        self.assertEqual(result["path"], ["classify", "parcel", "policy", "recommend"])
        payload = client.submit.call_args.args[0]
        self.assertEqual(payload["session_id"], "FD-104")
        self.assertEqual([s["kind"] for s in payload["spans"]].count("tool"), 2)
        self.assertTrue(all(s["kind"] != "model" for s in payload["spans"]))
        for raw in ("Personal words", "PKG-104", "In transit", "Dispatch"):
            self.assertNotIn(raw, str(payload))
        self.assertTrue(any(s.get("node") == "policy" for s in payload["spans"]))

    def test_no_ambiguous_or_unnecessary_lookup(self):
        with patch("examples.connected.routing.lookup", side_effect=AssertionError):
            self.assertEqual(routing.run("I was charged twice")["team"], "Billing")
            self.assertEqual(routing.run("Login failed")["team"], "Access")
            for text in (
                "Help?",
                "Damaged parcel PKG-104 and PKG-205",
                "Refund and crushed parcel PKG-104",
            ):
                self.assertEqual(routing.run(text)["team"], "Review")
        for text in ("damaged parcel PKG-000", "delay for PKG-356"):
            self.assertEqual(routing.run(text)["team"], "Review")
        self.assertEqual(
            routing.run("I have a photo for damaged order PKG-205")["team"], "Dispatch"
        )
        self.assertEqual(routing.run("my parcel is late")["team"], "Dispatch")

    def test_graph_evidence_remains_on_the_revision_it_checked(self):
        item = create("FD-1", "Sample", "I was charged twice")
        item["routing"] = routing.run(item["text"])
        change(item, "I have a damaged parcel.")
        self.assertNotIn("routing", item)
        self.assertEqual(item["past"][0]["routing"]["team"], "Billing")
        self.assertIsNone(item["receipt"])
