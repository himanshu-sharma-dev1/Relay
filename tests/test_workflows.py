from datetime import timedelta
from unittest.mock import patch

from django.test import override_settings
from django.utils import timezone

from .test_studio_agents import ROOT, PersonalCase


def node(key, kind, next="", alt="", **config):
    return dict(key=key, kind=kind, next=next, otherwise=alt, config=config)


def route(*middle, trigger="manual"):
    return [
        node("source", trigger, middle[0]["key"] if middle else "done"),
        *middle,
        node("done", "finish", outcome="done"),
    ]


DISPATCH = route(
    node("review", "review", "dispatch", "hold", note="Confirm one synthetic job."),
    node("dispatch", "n8n", "verify", scenario="success"),
    node("verify", "receipt", "done"),
    node("hold", "finish", outcome="held"),
)
INPUT = {"text": "PKG-104 arrived damaged", "reference": "PKG-104"}


@override_settings(RELAY_WORKFLOW_LAB=True)
class WorkflowTests(PersonalCase):
    def call(self, op, status=200, **body):
        r = self.post("workflows", op, **body)
        self.assertEqual(r.status_code, status, r.content[:220])
        return r.json()

    def save(self, nodes, **extra):
        return self.call("save", name="Inspect delivery", nodes=nodes, **extra)["id"]

    def begin(self, edition, key="once", payload=INPUT):
        params = dict(edition=edition, input=payload)
        preview = self.call("preview", **params)
        return self.call("start", **params, signature=preview["signature"], key=key)

    def act(self, r, op="advance", status=200, **extra):
        return self.call(op, status, run=r["id"], version=r["version"], **extra)

    def test_validation_and_scoped_access(self):
        for graph in (
            route(node("loop", "map", "loop", path="source.text")),
            route(node("rogue", "script", "done")),
            route(node("map", "map", "done", path="later.answer")),
            route(*DISPATCH[2:-2]),
            route(node("wait", "wait", "done", seconds=-1)),
            [*route(), node("dead", "finish", outcome="held")],
        ):
            self.call("save", 400, name="Unsafe", nodes=graph)
        self.client.logout()
        self.assertEqual(self.client.get(ROOT + "workflows").status_code, 403)

    def test_map_branch_parallel_and_resume(self):
        graph = route(
            node("fan", "parallel", "label", references=["PKG-104", "PKG-999"]),
            node("label", "map", "route", path="fan.count", prefix="Found "),
            node(
                "route",
                "condition",
                "delay",
                "hold",
                path="label.value",
                operator="is",
                value="Found 1",
            ),
            node("delay", "wait", "done", seconds=30),
            node("hold", "finish", outcome="held"),
        )
        edition = self.save(graph)
        run = self.begin(edition)
        self.assertEqual(run["state"], "waiting")
        self.assertEqual(run["steps"][1]["output"]["items"][1]["status"], "empty")
        self.act(run, status=409)
        from apps.workflows.models import Execution

        Execution.objects.update(wake=timezone.now() - timedelta(seconds=1))
        done = self.act(run)
        self.assertEqual(done["state"], "done")
        self.assertEqual(self.begin(edition)["id"], done["id"])
        self.assertEqual(len(self.begin(edition)["steps"]), len(done["steps"]))
        payload = {"text": "different"}
        preview = self.call("preview", edition=edition, input=payload)
        self.call(
            "start", 409, edition=edition, key="once", input=payload, signature=preview["signature"]
        )

    @patch("apps.workflows.dispatch.read")
    @patch("apps.workflows.dispatch.send")
    def test_never_resend_on_timeout(self, send, read):
        send.return_value = {"transport": "timeout"}
        read.return_value = dict(jobs=[], complete=False, fresh=False, issue="unavailable")
        r = self.begin(self.save(DISPATCH))
        self.assertEqual(r["state"], "review")
        send.assert_not_called()
        self.act(r, "approve", 409, signature="wrong")
        sent = self.act(r, "approve", signature=r["proposal"]["signature"])
        self.assertEqual(sent["state"], "unknown")
        self.act(r, "approve", 409, signature=r["proposal"]["signature"])
        key = sent["correlation"]
        read.return_value = dict(
            jobs=[
                {"job_id": "job-" + key, "branch": "east", "owner": "East desk", "enquiry_id": key}
            ],
            complete=True,
            fresh=True,
        )
        verified = self.act(sent, "recheck")
        self.assertEqual(verified["state"], "verified")
        send.assert_called_once()
        self.act(verified, "recheck", 409)

    @patch("apps.workflows.dispatch.send")
    def test_stale_approval_and_denial(self, send):
        from apps.workflows.models import Execution

        version = self.save(DISPATCH)
        r = self.begin(version)
        Execution.objects.update(expires=timezone.now() - timedelta(minutes=1))
        self.act(r, "approve", 409, signature=r["proposal"]["signature"])
        refreshed = self.act(r, "renew")
        self.assertNotEqual(refreshed["proposal"]["signature"], r["proposal"]["signature"])
        held = self.act(refreshed, "reject", signature=refreshed["proposal"]["signature"])
        self.assertEqual(held["state"], "held")
        send.assert_not_called()

    @patch("apps.projects.runtime.structured")
    def test_model_requires_second_confirmation_and_links_evaluation(self, model):
        rev = self.make_agent()
        graph = route(
            node("reply", "agent", "check", revision=rev["id"], path="source.text"),
            node("check", "evaluate", "done", "hold", from_step="reply"),
            node("hold", "finish", outcome="held"),
        )
        run = self.begin(self.save(graph))
        self.assertEqual(run["state"], "inspect")
        model.assert_not_called()
        self.act(run, "generate", 409, signature="invalid")
        preview = self.act(run, "inspect")
        model.return_value = ({"answer": "Need a photo", "team": "Dispatch", "citation": ""}, {})
        done = self.act(run, "generate", signature=preview["signature"])
        self.assertEqual(done["state"], "done")
        self.assertEqual(done["steps"][-2]["output"]["passed"], True)
        self.assertEqual(
            next(s for s in done["steps"] if s["action"] == "generate")["trace"],
            self.ws.project_runs.get().id,
        )
        model.assert_called_once()

    def test_webhook_and_schedule_only_queue_and_allow_revocation(self):
        from apps.workflows.models import Trigger

        graph = route(trigger="webhook")
        edition = self.save(graph)
        grant = self.call("enable", edition=edition)

        def receive(token, text=INPUT):
            return self.client.post(
                ROOT + "workflows/intake",
                {"request_id": "node-7", "input": text},
                content_type="application/json",
                HTTP_AUTHORIZATION="Bearer " + token,
            )

        self.assertEqual(receive("wf_bad").status_code, 403)
        queued = receive(grant["secret"])
        self.assertEqual(queued.status_code, 202)
        self.assertEqual(queued.json()["state"], "ready")
        self.assertTrue(receive(grant["secret"]).json()["duplicate"])
        self.assertEqual(receive(grant["secret"], {"text": "Other"}).status_code, 409)
        self.call("disable", trigger=grant["id"])
        self.assertEqual(receive(grant["secret"]).status_code, 403)
        schedule = route(trigger="schedule")
        schedule[0]["config"] = {"minutes": 5}
        task = self.call("enable", edition=self.save(schedule), input=INPUT)
        self.assertEqual(self.call("tick")["queued"], [])
        Trigger.objects.filter(pk=task["id"]).update(due=timezone.now() - timedelta(days=4))
        tick = self.call("tick")["queued"]
        self.assertEqual(len(tick), 1)
        self.assertEqual(self.call("tick")["queued"], [])
        self.assertEqual(self.ws.project_runs.count(), 0)
        detail = self.client.get(ROOT + "workflows", {"run": tick[0]}).json()
        self.assertEqual(detail["steps"], [])
        self.assertEqual(self.act(detail)["state"], "done")

    @patch("apps.workflows.dispatch.send")
    @patch("apps.projects.sources.read")
    def test_review_cannot_outlive_source(self, read, send):
        graph = route(*DISPATCH[1:-1], trigger="fielddesk")
        read.return_value = {"text": "Asked for a return", "project": "support"}
        run = self.begin(self.save(graph), payload={"event": "sample"})
        read.return_value = {"text": "Revised input", "project": "support"}
        self.act(run, "approve", 409, signature=run["proposal"]["signature"])
        self.act(run, "renew", 409)
        self.assertEqual(self.act(run, "cancel")["state"], "cancelled")
        send.assert_not_called()

    @patch("apps.workflows.dispatch.read")
    @patch("apps.workflows.dispatch.send")
    def test_receipt_deadline_and_conflict(self, send, read):
        from apps.ingestion.models import Enquiry

        send.return_value = {"transport": "success", "http": 200}
        read.return_value = dict(jobs=[], complete=True, fresh=True)
        r = self.begin(self.save(DISPATCH))
        r = self.act(r, "approve", signature=r["proposal"]["signature"])
        self.assertEqual(r["state"], "pending")
        Enquiry.objects.filter(pk=r["incident"]).update(
            submitted_at=timezone.now() - timedelta(seconds=301)
        )
        r = self.act(r, "recheck")
        self.assertEqual(r["state"], "missing")
        read.return_value["jobs"] = [
            dict(enquiry_id=r["correlation"], job_id="unexpected", branch="east", owner="East desk")
        ]
        self.assertEqual(self.act(r, "recheck")["state"], "unknown")
        send.assert_called_once()

    @patch("apps.projects.runtime.structured")
    def test_parent_and_child_pipeline_stop_independently(self, model):
        rev = self.make_agent()
        child = self.post(
            "pipelines",
            "save",
            name="Pair",
            steps=[{"revision": rev["id"], "review": True}, {"revision": rev["id"]}],
        ).json()
        graph = route(node("pair", "pipeline", "done", pipeline=child["id"], path="source.text"))
        r = self.begin(self.save(graph))
        inspection = self.act(r, "inspect")
        parent = self.act(r, "generate", signature=inspection["signature"])
        self.assertEqual(parent["state"], "subflow")
        pipeline = parent["steps"][-1]["pipeline"]
        self.act(parent, "collect", 409)
        model.return_value = ({"answer": "Check order", "citation": "", "team": "Billing"}, {})
        for i, action in enumerate(("advance", "approve", "advance"), 1):
            self.assertEqual(
                self.post("pipelines", action, id=pipeline, version=i).status_code, 200
            )
        self.assertEqual(self.act(parent, "collect")["state"], "done")
        self.assertEqual(model.call_count, 2)

    def test_owned_local_services(self):
        import os

        if os.getenv("RELAY_TEST_LAB") != "1":
            self.skipTest("Use the separate n8n and CRM exercise.")
        self.assertEqual(self.call("probe"), {"n8n": True, "crm": True})
        run = self.begin(self.save(DISPATCH))
        result = self.act(run, "approve", signature=run["proposal"]["signature"])
        self.assertEqual(result["state"], "verified", result["steps"][-2:])
        expected = next(s for s in result["steps"] if s["kind"] == "receipt")["output"]
        self.assertEqual(expected["jobs"][0]["job_id"], "job-" + result["correlation"])
