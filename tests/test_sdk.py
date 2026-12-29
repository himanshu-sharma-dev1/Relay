from unittest.mock import Mock

from django.test import SimpleTestCase
from langchain_core.runnables import RunnableLambda

from clients.python.relay_sdk import Client, observe
from clients.python.relay_sdk.langchain import RelayCallback


class ClientTests(SimpleTestCase):
    def test_plain_and_async_decorators_do_not_record_inputs(self):
        client = Client("fixture")
        client.submit = Mock(return_value={"stored": True})

        @observe("Read", kind="tool")
        def read(text):
            return text

        @client.observe("Dispatch", kind="chain")
        def dispatch(text):
            return read(text)

        self.assertEqual(dispatch("sensitive input"), "sensitive input")
        payload = client.submit.call_args.args[0]
        self.assertNotIn("sensitive", str(payload))
        self.assertEqual([s["name"] for s in payload["spans"]], ["Dispatch", "Read"])
        self.assertEqual(payload["spans"][1]["parent"], 0)
        with self.assertRaises(RuntimeError):
            with client.trace("failure") as trace, trace.span("prepare"):
                raise RuntimeError("sensitive cause")
        self.assertNotIn("sensitive", str(client.submit.call_args))
        self.assertTrue(client.submit.call_args.args[0]["failed"])

    async def test_async(self):
        c = Client("fixture")
        c.submit = Mock(return_value={"stored": True})

        @c.observe("Safe")
        async def task():
            return "secret"

        self.assertEqual(await task(), "secret")
        self.assertNotIn("secret", str(c.submit.call_args))

    def test_langchain_flow_records_real_parent_child_trace(self):
        client = Client("fixture")
        client.submit = Mock(return_value={"stored": True})
        chain = RunnableLambda(lambda text: text.strip()).with_config(
            run_name="Normalize"
        ) | RunnableLambda(lambda s: len(s)).with_config(run_name="Count")
        with client.trace("Review") as trace:
            result = chain.invoke(" sensitive ", config={"callbacks": [RelayCallback(trace)]})
        self.assertEqual(result, 9)
        self.assertEqual([s["parent"] for s in trace.spans], [None, 0, 0])
        self.assertEqual(trace.spans[1]["name"], "Normalize")
        self.assertNotIn("sensitive", str(client.submit.call_args))

    async def test_parallel_spans_and_recoverable_telemetry_failure(self):
        import asyncio

        client = Client("fixture")
        client.submit = Mock(side_effect=[OSError(), {"stored": True}])

        @client.observe("Downstream", kind="tool")
        async def nested():
            await asyncio.sleep(0)
            return 42

        async def branch(label):
            with trace.span(label, "chain"):
                return await nested()

        async with client.trace("Order", session_id="parcel", correlation_id="case") as trace:
            values = await asyncio.gather(branch("A"), branch("B"))
        self.assertEqual(values, [42, 42])
        self.assertIsNone(trace.receipt)
        self.assertEqual(trace.error, "OSError")
        self.assertEqual([x["parent"] for x in trace.spans], [None, 0, None, 2])
        self.assertTrue(trace.send()["stored"])
        self.assertEqual(client.submit.call_args_list[0], client.submit.call_args_list[1])

    def test_gemini_stream_captures_usage_only_and_no_unreported_timing(self):
        from types import SimpleNamespace

        from clients.python.relay_sdk.gemini import generate, stream

        client = Client("fixture")
        client.submit = Mock(return_value={"stored": True})
        sdk = Mock()
        answer = SimpleNamespace(
            text="Private response",
            usage_metadata=SimpleNamespace(
                prompt_token_count=8,
                candidates_token_count=9,
                thoughts_token_count=2,
                cached_content_token_count=3,
            ),
        )
        sdk.models.generate_content.return_value = answer
        sdk.models.generate_content_stream.return_value = iter([answer, answer])
        with client.trace("Draft") as trace:
            self.assertIs(generate(trace, sdk, model="test", contents="Private"), answer)
            self.assertEqual(len(list(stream(trace, sdk, model="test", contents="Private"))), 2)
        self.assertNotIn("Private", str(client.submit.call_args))
        self.assertNotIn("first_token_ms", trace.spans[0])
        self.assertIn("first_token_ms", trace.spans[1])
        self.assertEqual(trace.spans[1]["output"], 11)
        self.assertEqual(trace.spans[1]["cached"], 3)

    async def test_asgi_only_records_explicit_routes_and_status(self):
        from unittest.mock import AsyncMock

        from clients.python.relay_sdk.middleware import RelayASGI

        client = Client("fixture")
        client.submit = Mock(return_value={"stored": True})

        async def handler(scope, receive, send):
            await send({"type": "http.response.start", "status": 503})

        wrapper = RelayASGI(handler, client=client, prefixes=("/api",))
        for p in ("/api/health", "/api/credentials", "/other", "/api/orders/private"):
            await wrapper({"path": p, "type": "http"}, None, AsyncMock())
        self.assertEqual(client.submit.call_count, 1)
        self.assertEqual(client.submit.call_args.args[0]["spans"][0]["status"], 503)
        self.assertNotIn("private", str(client.submit.call_args))

    def test_django_middleware_stays_off_until_configured(self):
        from django.http import HttpResponse
        from django.test import RequestFactory

        from clients.python.relay_sdk.middleware import RelayMiddleware

        with self.settings(RELAY_TRACE_PREFIXES=["/service"], RELAY_TRACE_KEY="fixture"):
            wrapper = RelayMiddleware(lambda request: HttpResponse("Private", status=201))
            wrapper.client.submit = Mock(return_value={"stored": True})
            for p in ("/service/auth", "/service/health", "/service/case"):
                self.assertEqual(wrapper(RequestFactory().get(p)).status_code, 201)
            self.assertEqual(wrapper.client.submit.call_count, 1)
            self.assertNotIn("Private", str(wrapper.client.submit.call_args))
            self.assertEqual(wrapper.client.submit.call_args.args[0]["spans"][0]["status"], 201)
