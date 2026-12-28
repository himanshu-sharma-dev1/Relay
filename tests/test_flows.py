from copy import deepcopy
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings

from apps.workspaces.models import Membership, Workspace

URL = "/api/v1/flows"


def edge(source, target, port="next"):
    return {"source": source, "target": target, "port": port}


def node(key, kind, **data):
    return {"id": key, "kind": kind, "x": 0, "y": 100, **data}


def fixture():
    return {
        "name": "Escalate a mismatch",
        "graph": {
            "nodes": [
                node("a", "start"),
                node("b", "condition", field="status", value="mismatch"),
                node("c", "escalate"),
                node("d", "tag", value="dispatch"),
                node("f", "finish"),
            ],
            "edges": [
                edge("a", "b"),
                edge("b", "c", "yes"),
                edge("b", "f", "no"),
                edge("c", "d"),
                edge("d", "f"),
            ],
        },
    }


class FlowTests(TestCase):
    def setUp(self):
        self.client.post("/api/v1/demo/runs")
        self.ws = Workspace.objects.get()
        self.case = self.ws.enquiry_set.get(scenario="no-owner")
        self.body = fixture()

    def post(self, op, **extra):
        return self.client.post(
            URL,
            {**self.body, "op": op, "case": self.case.pk, **extra},
            content_type="application/json",
        )

    def test_versioned_definition_requires_head_and_retains_revision(self):
        created = self.post("save").json()
        self.assertEqual(created["version"], 1)
        self.body["name"] = "New name"
        edit = {"id": created["id"], "version": 1}
        self.assertEqual(self.post("save", **edit).json()["version"], 2)
        self.assertEqual(self.post("save", **edit).status_code, 409)
        data = self.client.get(URL).json()
        self.assertEqual(data["flows"][0]["name"], "New name")
        history = self.client.get(URL, edit).json()
        self.assertEqual(history["name"], "Escalate a mismatch")
        self.assertEqual(history["graph"], self.body["graph"])
        self.assertEqual(self.client.get(URL, {**edit, "version": 500}).status_code, 404)

    def test_simulate_then_apply_with_single_use_ledger_and_audit(self):
        dry = self.post("preview").json()
        self.assertEqual([s["id"] for s in dry["steps"]], list("abcdf"))
        self.assertEqual(dry["steps"][1]["port"], "yes")
        self.assertEqual(dry["effects"], 2)
        self.assertEqual(self.case.incident.phase, "open")
        run = self.post("run", ticket=dry["ticket"]).json()
        self.assertEqual(run["effects"], 2)
        again = self.post("run", ticket=dry["ticket"]).json()
        self.assertEqual(again["id"], run["id"])
        self.case.incident.refresh_from_db()
        self.assertEqual(self.case.incident.phase, "escalated")
        self.assertEqual(self.case.incident.priority, "critical")
        self.assertEqual(self.case.incident.tag, "dispatch")
        self.assertEqual(self.case.incident.version, 3)
        self.assertEqual(self.case.activity.filter(action__contains="Tagged").count(), 1)
        data = self.client.get(URL).json()
        self.assertEqual(len(data["runs"]), 1)
        self.assertNotIn("ticket", data["runs"][0])
        trace = self.client.get(URL, {"run": run["id"]}).json()
        self.assertEqual(trace["steps"], dry["steps"])
        self.assertEqual(trace["graph"], self.body["graph"])

    def test_false_branch_and_no_open_incident_are_read_only(self):
        other = self.ws.enquiry_set.get(scenario="happy-path")
        dry = self.post("preview", case=other.pk).json()
        self.assertEqual([s["id"] for s in dry["steps"]], list("abf"))
        self.assertEqual(dry["steps"][1]["port"], "no")
        self.assertEqual(dry["effects"], 0)
        self.assertIsNone(dry["ticket"])
        self.body["graph"]["nodes"][1]["value"] = "verified"
        dry = self.post("preview", case=other.pk).json()
        self.assertTrue(dry["blocked"])
        self.assertIsNone(dry["ticket"])

    def test_ticket_is_bound_to_case_graph_actor_and_revision(self):
        token = self.post("preview").json()["ticket"]
        self.assertEqual(self.post("run", ticket=token + "x").status_code, 409)
        with patch("django.core.signing.time.time", return_value=4102444800):
            self.assertEqual(self.post("run", ticket=token).status_code, 409)
        self.assertEqual(self.post("run", ticket=token, name="Changed").status_code, 409)
        changed = deepcopy(self.body["graph"])
        changed["nodes"][3]["value"] = "different"
        self.assertEqual(self.post("run", ticket=token, graph=changed).status_code, 409)
        self.assertEqual(
            self.post("run", ticket=token, case=self.ws.enquiry_set.first().pk).status_code, 409
        )
        self.client.post(
            "/api/v1/board",
            {
                "operation": "priority",
                "value": "high",
                "items": [{"id": self.case.pk, "revision": 1, "version": 1}],
            },
            content_type="application/json",
        )
        self.assertEqual(self.post("run", ticket=token).status_code, 409)
        self.assertEqual(self.case.incident.tag, "")
        self.assertEqual(self.client.get(URL).json()["runs"], [])

    def test_malformed_or_executable_graphs_never_enter_library(self):
        def variant(nodes=None, edges=None):
            return {
                "nodes": nodes or self.body["graph"]["nodes"],
                "edges": edges or self.body["graph"]["edges"],
            }

        nodes = self.body["graph"]["nodes"]
        edges = self.body["graph"]["edges"]
        for bad in [
            {},
            None,
            [],
            variant(nodes=[None]),
            variant(edges=[None]),
            variant(nodes=nodes * 10),
            variant(nodes=nodes + [node("g", "finish")]),
            variant(nodes=nodes + [node("a", "start")]),
            variant(nodes=[node("a", "start", parameters={"credential": "secret"})] + nodes[1:]),
            variant(nodes=[node("a", "script")] + nodes[1:]),
            variant(edges=edges[:-1]),
            variant(edges=edges[:-1] + [edge("d", "b")]),
            variant(edges=edges + [edge("b", "d", "yes")]),
            variant(edges=edges[:-1] + [edge("d", "unknown")]),
            variant(nodes=[node("a", "start", x=True)] + nodes[1:]),
            variant(nodes=[node("a", "start", x=999999)] + nodes[1:]),
            variant(
                nodes=nodes[:1] + [node("b", "condition", field="status", value="oops")] + nodes[2:]
            ),
        ]:
            with self.subTest(bad=bad):
                self.assertEqual(self.post("save", graph=bad).status_code, 400)
        self.assertEqual(self.client.get(URL).json()["flows"], [])

    def test_other_sandbox_cannot_read_or_run_definition(self):
        saved = self.post("save").json()
        token = self.post("preview").json()["ticket"]
        other = Client()
        other.post("/api/v1/demo/runs")
        self.assertEqual(other.get(URL).json()["flows"], [])
        self.assertEqual(other.get(URL, {"id": saved["id"], "version": 1}).status_code, 404)
        self.assertEqual(
            other.post(
                URL,
                {**self.body, "op": "run", "ticket": token, "case": self.case.pk},
                content_type="application/json",
            ).status_code,
            409,
        )

    @override_settings(DEMO=False)
    def test_viewer_cannot_change_workspace_or_run_flow(self):
        user = get_user_model().objects.create_user("auditor")
        self.client.force_login(user)
        real = Workspace.objects.create(source="client", name="Team")
        Membership.objects.create(user=user, workspace=real, role="viewer")
        self.assertEqual(self.client.get(URL).status_code, 200)
        self.assertEqual(self.post("save").status_code, 403)
        self.assertEqual(self.post("run").status_code, 403)

    def test_rehearsal_compares_effect_values_not_graph_positions(self):
        baseline = self.post("save").json()
        report = self.post("rehearse", baseline=baseline).json()
        self.assertEqual(len(report["cases"]), 15)
        self.assertEqual(report["visits"], {"a": 15, "b": 15, "c": 2, "d": 2, "f": 15})
        self.assertEqual(report["branches"]["b:no"], 13)
        self.assertEqual(report["paths"], 2)
        self.assertFalse(any(c["changed"] for c in report["cases"]))
        self.body["graph"]["nodes"][0]["x"] += 60
        self.body["graph"]["nodes"][3]["value"] = "new-tag"
        changed = self.post("rehearse", baseline=baseline).json()
        differences = [c for c in changed["cases"] if c["changed"]]
        self.assertEqual(len(differences), 2)
        self.assertEqual(differences[0]["previous"], differences[0]["effects"])
        self.assertNotIn("ticket", str(changed))
        self.assertEqual(self.client.get(URL).json()["runs"], [])
        self.assertEqual(self.case.incident.phase, "open")

    def test_rehearsal_scopes_saved_versions_and_ignores_empty_sample(self):
        other = Client()
        other.post("/api/v1/demo/runs")
        saved = other.post(URL, {**self.body, "op": "save"}, content_type="application/json").json()
        self.assertEqual(self.post("rehearse", baseline=saved).status_code, 404)
        self.assertEqual(self.post("rehearse", baseline=[]).status_code, 400)
        self.assertEqual(self.post("rehearse", q={}).status_code, 400)
        self.assertEqual(self.post("rehearse", q="no-case-found").json()["cases"], [])
        self.body["graph"]["nodes"][1]["value"] = "verified"
        data = self.post("rehearse", q="1040").json()
        self.assertEqual(len(data["cases"]), 1)
        self.assertTrue(data["cases"][0]["blocked"])
        self.assertEqual(data["cases"][0]["effects"], 0)
        self.assertNotIn("c:next", data["branches"])

    def test_rehearsal_query_count_and_cap(self):
        from apps.flows.rehearsal import rehearse
        from apps.flows.schema import compile_graph
        from apps.ingestion.models import Enquiry

        Enquiry.objects.bulk_create(
            [
                Enquiry(
                    workspace=self.ws,
                    external_id=f"BULK-{i}",
                    branch="north",
                    submitted_at=self.case.submitted_at,
                )
                for i in range(205)
            ]
        )
        with self.assertNumQueries(3):
            report = rehearse(self.ws, "Demo operator", compile_graph(self.body), {})
        self.assertTrue(report["truncated"])
        self.assertEqual(len(report["cases"]), 200)
        self.assertTrue(all(c["status"] == "pending" for c in report["cases"]))
