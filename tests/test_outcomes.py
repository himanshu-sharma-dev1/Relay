"""What the client requests screen may count and expose."""

from datetime import timedelta

from django.utils import timezone

from apps.gateway.models import ClientReturn
from apps.workspaces.models import Workspace
from apps.workspaces.personal import ACTOR

from .test_studio_agents import ROOT, PersonalCase


class OutcomeTests(PersonalCase):
    def setUp(self):
        super().setUp()
        revision = self.make_agent()
        self.app = self.ws.client_apps.create(name="Courier", environment="staging")
        self.grant = self.ws.grants.create(
            name="Courier web",
            kind="invoke",
            application=self.app,
            revision_id=revision["id"],
            target="support",
            digest="example",
        )

    def attempt(self, key="ticket-22", passed=False, actor=ACTOR, trace=None):
        run = self.ws.project_runs.create(
            actor=actor,
            model="fixture",
            project="assistant",
            source="Private source",
            prompt="Private instructions",
            report={
                "trace": trace
                if trace is not None
                else [
                    {"label": "Lookup", "ms": 1},
                    {"label": "Generate", "input": 40, "output": 22, "usd": 0.000035, "ms": 230},
                    {"label": "Judge", "input": 70, "output": 10, "usd": 0.00011, "ms": 170},
                ],
                "ms": 401,
                "checks": {"Handbook citation": True, "No refund commitment": passed},
                "judge": {"score": 5, "reason": "Private reason"},
                "passed": passed,
                "output": {"answer": "Private answer"},
            },
        )
        return self.grant.requests.create(request_id=key, run=run, reads=3, replays=4)

    def query(self, **params):
        response = self.client.get(ROOT + "developer", params)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_trace_cost_basis_uses_the_actual_return_not_a_successful_api_read(self):
        held = self.attempt()
        plain = self.attempt("plain", passed=True)
        expired = self.attempt("expired", passed=True)
        verified = self.attempt("verified", passed=True)
        other = self.attempt("elsewhere", actor="elsewhere")
        for job, state in (
            (held, "held"),
            (expired, "approved"),
            (verified, "verified"),
            (other, "verified"),
        ):
            ClientReturn.objects.create(
                request=job,
                state=state,
                source_id=job.request_id,
                source_version=1,
                source_digest="private",
                expires=timezone.now() - timedelta(seconds=1),
            )
        result = self.client.get(ROOT + "traces").json()["links"]
        self.assertNotIn(str(other.run_id), result)
        self.assertNotIn("destination", result[str(plain.run_id)])
        for item, expected in ((verified, "verified"), (expired, "expired"), (held, "held")):
            target = result[str(item.run_id)]["destination"]
            self.assertEqual(
                target,
                {
                    "channel": f"app-{self.app.pk}",
                    "name": "Courier",
                    "environment": "staging",
                    "state": expected,
                },
            )
        self.assertNotIn("private", str(result))

    def test_session_follows_only_the_current_app_and_visible_requests(self):
        item = self.attempt()
        fixed = self.attempt("second", passed=True)
        hidden = self.attempt("other-owner", actor="other-owner")
        self.grant.requests.all().update(session_id="invoice-9", correlation_id="order")
        for n, job in enumerate((item, fixed), start=1):
            delivery = ClientReturn.objects.create(
                request=job,
                state="verified" if n == 2 else "held",
                source_id="I9",
                source_version=n,
                source_digest="private",
            )
            delivery.observations.create(state=delivery.state, evidence={"customer": "private"})
        trace = {
            "name": "Read order",
            "ms": 30,
            "failed": False,
            "spans": [
                {"kind": "http", "failed": False, "name": "API", "ms": 30},
                {"kind": "tool", "failed": False, "name": "Database", "ms": 10, "attempt": 2},
            ],
        }

        def send(grant, key, job=None, session="invoice-9"):
            return grant.traces.create(
                trace_id=key,
                invocation=job,
                session_id=session,
                correlation_id="order",
                payload=trace,
            )

        other = self.ws.client_apps.create(name="Courier", environment="production")
        another = self.ws.grants.create(
            name="other app", kind="ingest", application=other, digest="other"
        )
        reported = self.ws.grants.create(
            name="reports", kind="ingest", application=self.app, digest="reports"
        )
        loose = self.ws.grants.create(name="unassigned", kind="ingest", digest="unassigned")
        send(reported, "first", item)
        stored = send(reported, "also-first", item)
        unlinked = send(reported, "independent")
        send(another, "other")
        send(reported, "wrong-session", item, session="sibling")
        send(reported, "foreign", hidden)
        unassigned = send(loose, "loose")
        path = ROOT + "app-session"
        response = self.client.get(path, {"request": item.id})
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(self.client.get(path, {"trace": stored.id}).json(), data)
        self.assertEqual(data["application"]["id"], self.app.id)
        self.assertEqual(data["total"], {"requests": 2, "traces": 3})
        self.assertEqual([r["id"] for r in data["requests"]], [item.id, fixed.id])
        self.assertEqual(
            [r["destination"]["state"] for r in data["requests"]], ["held", "verified"]
        )
        self.assertEqual(data["requests"][1]["observation"]["state"], "verified")
        self.assertEqual(data["traces"][-1]["id"], unlinked.id)
        self.assertIsNone(data["traces"][-1]["invocation"])
        self.assertEqual(data["traces"][0]["retries"], 1)
        self.assertEqual(data["traces"][0]["tools"], 1)
        self.assertNotIn("private", str(data).lower())
        self.assertNotIn("wrong-session", str(data))
        for params, status in (
            ({}, 400),
            ({"trace": stored.id, "request": item.id}, 400),
            ({"request": hidden.id}, 404),
            ({"trace": unassigned.id}, 404),
            ({"request": "invoice-9"}, 400),
            ({"trace": 987654}, 404),
        ):
            self.assertEqual(self.client.get(path, params).status_code, status)
        self.assertEqual(
            self.client.get(path, {"trace": stored.id}, REMOTE_ADDR="198.51.100.8").status_code, 403
        )

    def test_policy_miss_despite_judge_score_and_metering_without_double_count(self):
        item = self.attempt()
        delivery = ClientReturn.objects.create(
            request=item,
            state="held",
            source_id="FD-356",
            source_version=2,
            source_digest="private",
        )
        self.grant.traces.create(
            invocation=item, trace_id="app-trace", payload={"spans": [{"usd": 8}]}
        )
        row = self.query()["requests"][0]
        self.assertEqual(row["delivery"], delivery.id)
        self.assertEqual(row["destination"]["state"], "held")
        self.assertEqual(row["destination"]["source"], "FD-356")
        self.assertEqual(row["failed_checks"], ["No refund commitment"])
        self.assertEqual(row["score"], 5)
        self.assertEqual(row["usage"], {"calls": 2, "priced": 2, "tokens": 142, "usd": 0.000145})
        self.assertNotIn("private", str(row).lower())
        self.assertEqual(ClientReturn.objects.get().observations.count(), 0)

    def test_partial_usage_and_approval_expiry_are_explicit_and_read_only(self):
        item = self.attempt(
            passed=True,
            trace=[
                {"label": "Generate", "input": 33, "output": 4, "usd": 0.0001},
                {"label": "Judge", "error": "provider error"},
            ],
        )
        expiry = timezone.now() - timedelta(minutes=1)
        delivery = ClientReturn.objects.create(
            request=item, state="approved", expires=expiry, source_version=4, source_id="FD-500"
        )
        row = self.query(invocation=item.id)["requests"][0]
        self.assertEqual(row["usage"], {"calls": 2, "priced": 1, "tokens": None, "usd": None})
        self.assertEqual(row["destination"]["state"], "expired")
        self.assertEqual(
            self.client.get(ROOT + "returns", {"id": delivery.id}).json()["state"], "expired"
        )
        delivery.refresh_from_db()
        self.assertEqual(delivery.state, "approved")

    def test_server_scopes_apply_before_window_and_exclude_other_actors(self):
        item = self.attempt("old", passed=True)
        self.grant.requests.filter(pk=item.pk).update(created=timezone.now() - timedelta(days=9))
        self.attempt("foreign", actor="someone_else")
        self.attempt("recent")
        legacy = self.ws.grants.create(
            name="Legacy", kind="invoke", revision_id=self.grant.revision_id, digest="legacy"
        )
        for index in range(101):
            legacy.requests.create(request_id="pending-" + str(index))
        other = Workspace.objects.create(source="other", name="Other")
        private = other.client_apps.create(name="Private", environment="staging")
        app = self.query(application=self.app.pk, days=7)
        self.assertEqual(app["request_count"], 1)
        self.assertEqual(app["requests"][0]["request_id"], "recent")
        self.assertIsNone(app["requests"][0]["destination"])
        self.assertEqual(self.query(application=self.app.pk)["request_count"], 2)
        result = self.query(application="unassigned")
        self.assertEqual(result["request_count"], 101)
        self.assertEqual(len(result["requests"]), 100)
        self.assertIsNone(result["requests"][0]["usage"]["usd"])
        self.assertEqual(
            self.client.get(ROOT + "developer", {"application": private.pk}).status_code, 404
        )
        for params in [{"application": "-1"}, {"application": 2**65}, {"days": 2}, {"days": "-7"}]:
            self.assertEqual(self.client.get(ROOT + "developer", params).status_code, 400)

    def captured(self, key, text, grant=None, actor=ACTOR):
        request = self.attempt(key, actor=actor)
        if grant:
            request.grant = grant
            request.save(update_fields=["grant"])
        run = request.run
        run.retained_input = {"text": text}
        run.save(update_fields=["retained_input"])
        return ClientReturn.objects.create(
            request=request, state="held", source_version=1, source_id=key
        )

    def batch(self, *ids):
        return self.client.get(ROOT + "return-trials", {"batch": ",".join(str(i) for i in ids)})

    def test_capture_requests_in_order_as_reviewable_source_labels(self):
        charge = self.captured("FD-3", "I was charged twice.")
        damage = self.captured("FD-4", "The parcel arrived damaged.")
        response = self.batch(damage.pk, charge.pk)
        self.assertEqual(response.status_code, 200)
        bundle = response.json()
        self.assertEqual(self.ws.evaluation_sets.count(), 0)
        self.assertEqual([x["expect"]["team"] for x in bundle["cases"]], ["Dispatch", "Billing"])
        self.assertEqual(
            [x["source_run"] for x in bundle["cases"]],
            [damage.request.run_id, charge.request.run_id],
        )
        self.assertTrue(all(x["passed"] and x["policy"] == "support" for x in bundle["cases"]))
        self.assertNotIn("Private answer", str(bundle))
        saved = self.post("datasets", "save", **bundle)
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(self.ws.evaluation_sets.get().cases[0]["policy"], "support")
        bundle["cases"][0]["text"] = "Different input"
        self.assertEqual(self.post("datasets", "save", **bundle).status_code, 400)

    def test_snapshot_excludes_other_users_and_rejects_mixed_apps_or_duplicates(self):
        row = self.captured("FD-8", "I was charged twice.")
        unknown = self.captured("FD-9", "I was charged twice.", actor="another-owner")
        other = self.ws.client_apps.create(name="Warehouse", environment="test")
        different = self.ws.grants.create(
            name="Other client",
            kind="invoke",
            revision_id=self.grant.revision_id,
            application=other,
            target="support",
            digest="example2",
        )
        other_row = self.captured("FD-5", "The parcel arrived damaged.", grant=different)
        for ids in [
            (row.pk, row.pk),
            (row.pk, other_row.pk),
            ("x",),
            (2**64,),
            (),
            tuple(range(1, 22)),
        ]:
            self.assertEqual(self.batch(*ids).status_code, 400)
        for missing in [unknown.pk, 8888]:
            self.assertEqual(self.batch(row.pk, missing).status_code, 404)
        self.assertEqual(self.ws.evaluation_sets.count(), 0)
