from django.test import Client
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import (
    ExportTraceServiceRequest,
    ExportTraceServiceResponse,
)

from apps.gateway.models import ExternalTrace

from .test_studio_agents import ROOT, PersonalCase

URL = ROOT + "otlp/v1/traces"


def packet(*rows):
    data = ExportTraceServiceRequest()
    resource = data.resource_spans.add()
    resource.resource.attributes.add(key="service.name").value.string_value = "PRIVATE_HOST"
    scope = resource.scope_spans.add()
    for i, name, parent in rows:
        span = scope.spans.add(
            trace_id=bytes.fromhex("13" * 16),
            span_id=i.to_bytes(8),
            name=name,
            parent_span_id=parent.to_bytes(8) if parent else b"",
            start_time_unix_nano=(i + 1) * 1000000,
            end_time_unix_nano=(12 - i) * 1000000,
        )
        if i == 2:
            span.attributes.add(
                key="gen_ai.request.model"
            ).value.string_value = "gemini-3.1-flash-lite"
            span.attributes.add(key="gen_ai.usage.input_tokens").value.int_value = 120
            span.attributes.add(key="gen_ai.usage.output_tokens").value.int_value = 45
            span.attributes.add(key="gen_ai.prompt").value.string_value = "PRIVATE_QUESTION"
            span.events.add(name="PRIVATE_TEXT")
        if i == 3:
            span.status.code = 2
            span.status.message = "PRIVATE_ERROR"
    return data.SerializeToString()


class OtelTests(PersonalCase):
    def channel(self, kind="ingest", **grant):
        props = self.post("developer", "issue", kind=kind, name="Telemetry test", **grant).json()
        return Client(
            enforce_csrf_checks=True,
            HTTP_HOST="127.0.0.1",
            HTTP_AUTHORIZATION="Bearer " + props["secret"],
        ), props["id"]

    def send(self, client, body, **kw):
        return client.post(URL, body, content_type="application/x-protobuf", **kw)

    def test_official_protobuf_child_before_parent_retry_and_minimum_retention(self):
        channel, pk = self.channel()
        child = packet((2, "Completion", 1))
        parent = packet((1, "Request", 0), (3, "Quality check", 1))
        res = self.send(channel, child)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res["Content-Type"], "application/x-protobuf")
        self.assertFalse(
            ExportTraceServiceResponse.FromString(res.content).HasField("partial_success")
        )
        self.assertTrue(ExternalTrace.objects.get().payload["incomplete"])
        for _ in range(2):
            self.assertEqual(self.send(channel, parent).status_code, 200)
        trace = ExternalTrace.objects.get()
        self.assertNotIn("PRIVATE", str([trace.payload, trace.fragments]))
        r = self.client.get(ROOT + "developer").json()["traces"][0]
        self.assertFalse(r["incomplete"])
        self.assertTrue(r["failed"])
        self.assertEqual(r["name"], "Request")
        self.assertNotIn("fragments", r)
        self.assertEqual([s["parent"] for s in r["spans"]], [None, 0, 0])
        self.assertEqual(r["spans"][1]["output"], 45)
        self.assertGreater(r["spans"][1]["usd"], 0)
        self.assertEqual(self.send(channel, packet((1, "New name", 0))).status_code, 409)
        self.assertEqual(ExternalTrace.objects.get().payload, trace.payload)
        self.post("developer", "revoke", id=pk)
        self.assertEqual(self.send(channel, child).status_code, 403)

    def test_invoke_grant_and_invalid_envelopes_cannot_create_traces(self):
        agent = self.make_agent()
        self.post("registry", "publish", revision=agent["id"])
        invoke, _ = self.channel("invoke", revision=agent["id"])
        trace, _ = self.channel()
        data = packet((1, "Request", 0))
        self.assertEqual(self.send(invoke, data).status_code, 403)
        self.assertEqual(self.send(self.client, data).status_code, 403)
        self.assertEqual(self.send(trace, b"bad").status_code, 400)
        self.assertEqual(self.send(trace, packet((1, "root", 2), (2, "child", 1))).status_code, 400)
        self.assertEqual(self.send(trace, data, HTTP_CONTENT_ENCODING="gzip").status_code, 415)
        self.assertFalse(ExternalTrace.objects.exists())
