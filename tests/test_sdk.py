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
