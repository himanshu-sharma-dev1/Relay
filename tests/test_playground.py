from unittest.mock import patch

from .test_studio_agents import ROOT, PersonalCase


class PlaygroundTests(PersonalCase):
    def test_tool_schema_rejects_write_and_records_sanitized_reads(self):
        res = self.post("tools", "read", tool="orders", arguments={"reference": "PKG-104"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["result"]["state"], "In transit")
        self.assertEqual(
            self.post(
                "tools", "read", tool="orders", arguments={"reference": "PKG-104", "write": True}
            ).status_code,
            400,
        )
        self.assertEqual(
            self.post("tools", "read", tool="orders", arguments={"reference": "PKG-999"}).json()[
                "status"
            ],
            "empty",
        )
        self.assertEqual(
            self.post("tools", "read", tool="issue_refund", arguments={}).status_code, 400
        )
        listing = self.client.get(ROOT + "tools").json()
        self.assertEqual(len(listing["events"]), 2)
        self.assertNotIn("PKG-104", str(listing["events"]))

    def test_stdio_discovery_requires_approval_and_rechecks_actual_schema(self):
        body = {"tool": "mcp_orders", "arguments": {"reference": "PKG-104"}}
        self.assertEqual(self.post("tools", "read", **body).json()["status"], "denied")
        discovery = self.post("tools", "discover").json()
        self.assertTrue(discovery["read_only"])
        self.assertEqual(self.post("tools", "approve", fingerprint="old").status_code, 400)
        reply = self.post("tools", "approve", fingerprint=discovery["fingerprint"])
        self.assertEqual(reply.status_code, 200, reply.content[:100])
        probe = self.post("tools", "read", **body).json()
        self.assertEqual(probe["status"], "ok")
        self.assertEqual(probe["result"]["state"], "In transit")
        self.assertEqual(self.post("tools", "disable").status_code, 200)
        self.assertEqual(self.post("tools", "read", **body).json()["status"], "denied")

    @patch("apps.projects.runtime.structured")
    def test_pairs_keep_partial_results_and_input_is_opt_in(self, model):
        a = self.make_agent()
        b = self.make_agent(agent=a["agent"], head=1, prompt="Quote the handbook.")
        body = {
            "left": a["id"],
            "right": b["id"],
            "text": "My parcel was damaged",
            "remember": True,
        }
        preview = self.post("playground", "preview", **body).json()
        self.assertTrue(preview["prompt_only"])
        self.assertEqual(preview["calls"], 2)
        self.assertEqual(
            self.post("playground", "pair", **body, signature="stale").status_code, 400
        )
        self.assertFalse(model.called)
        model.side_effect = [
            ({"answer": "Use the form", "team": "Support", "citation": ""}, {}),
            ValueError(),
        ]
        pair = self.post("playground", "pair", **body, signature=preview["signature"]).json()
        self.assertTrue(pair["runs"][0]["passed"])
        self.assertFalse(pair["runs"][1]["passed"])
        self.assertEqual(model.call_count, 2)
        runs = self.client.get(ROOT + "playground?project=assistant").json()["inputs"]
        self.assertEqual(runs[0]["text"], body["text"])
        self.assertNotIn(body["text"], str(self.client.get(ROOT + "traces").json()["runs"]))

    @patch("apps.projects.selection.structured")
    def test_agent_cannot_choose_unlisted_action_or_expand_scope(self, model):
        a = self.make_agent(tools=["orders"])
        body = {"revision": a["id"], "text": "Locate PKG-104"}
        model.return_value = ({"tool": "delete"}, {})
        denied = self.post("tools", "choose", **body).json()
        self.assertEqual(denied["status"], "denied")
        self.assertNotIn("plan", denied)
        model.return_value = ({"tool": "orders"}, {"prompt_tokens": 2, "completion_tokens": 1})
        planned = self.post("tools", "choose", **body).json()
        self.assertEqual(planned["selected"], ["orders"])
        args = {**body, "project": "assistant", "plan": planned["plan"]}
        seen = self.post("projects", "inspect", **args).json()
        self.assertEqual(seen["data"]["order_status"]["state"], "In transit")
        self.assertEqual(
            self.post("projects", "inspect", **{**args, "text": "PKG-999"}).status_code, 400
        )
        self.assertEqual(
            self.post("projects", "inspect", **{**args, "plan": "edited"}).status_code, 400
        )
        self.assertEqual(model.call_count, 2)

    @patch("apps.projects.runtime.structured")
    def test_selective_memory_and_archived_fork(self, model):
        rev = self.make_agent()
        model.return_value = ({"answer": "See help", "citation": "", "team": "Support"}, {})
        body = {"text": "first", "revision": rev["id"]}
        for question in ("first", "second"):
            body["text"] = question
            sig = self.post("dialogues", "preview", **body).json()["signature"]
            chat = self.post("dialogues", "send", **body, signature=sig).json()
            body["thread"] = chat["id"]
        ids = [t["run"]["id"] for t in chat["turns"]]
        preview = self.post("dialogues", "preview", **body, include=[ids[0]]).json()["data"]
        self.assertEqual([x["question"] for x in preview["history"]], ["first"])
        self.assertEqual(self.post("dialogues", "preview", **body, include=[9999]).status_code, 400)
        self.post("dialogues", "archive", thread=chat["id"])
        next_v = self.make_agent(agent=rev["agent"], head=1, prompt="Be succinct")
        fork = self.post(
            "dialogues", "fork", thread=chat["id"], revision=next_v["id"], include=[ids[1]]
        ).json()
        self.assertEqual(fork["parent"], chat["id"])
        self.assertEqual(fork["turns"], [])
        inherited = self.post("dialogues", "preview", thread=fork["id"], text="why?").json()
        self.assertEqual(inherited["data"]["history"][0]["question"], "second")
        self.assertTrue(
            self.client.get(ROOT + "dialogues?id=" + str(chat["id"])).json()["archived"]
        )
