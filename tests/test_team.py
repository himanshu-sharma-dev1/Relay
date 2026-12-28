from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.incidents.models import Incident
from apps.operations.models import RoutingRule
from apps.workspaces.models import Membership, Workspace

TEAM = "/api/v1/team"
INBOX = "/api/v1/outcomes"


@override_settings(DEMO=False)
class TeamTests(TestCase):
    def setUp(self):
        self.person = get_user_model().objects.create_user("owner")
        self.staff = get_user_model().objects.create_user("handler")
        self.client.force_login(self.person)
        self.a = Workspace.objects.create(name="Alpha", source="a")
        self.b = Workspace.objects.create(name="Beta", source="b")
        self.c = Workspace.objects.create(name="Other", source="c")
        for ws in (self.a, self.b, self.c):
            ws.enquiry_set.create(external_id="SAME", branch=ws.source, submitted_at=timezone.now())
        self.manager = Membership.objects.create(user=self.person, workspace=self.a, role="manager")
        self.viewer = Membership.objects.create(user=self.person, workspace=self.b, role="viewer")

    def post(self, operation, ws=None, **data):
        return self.client.post(
            TEAM,
            {"operation": operation, **data},
            content_type="application/json",
            HTTP_X_RELAY_WORKSPACE=str((ws or self.a).pk),
        )

    def test_context_is_explicit_and_stateless(self):
        a = self.client.get(INBOX).json()
        self.assertEqual(a["workspaceId"], self.a.pk)
        self.assertEqual([ws["name"] for ws in a["workspaces"]], ["Alpha", "Beta"])
        self.assertEqual(a["rows"][0]["branch"], "a")
        b = self.client.get(INBOX, HTTP_X_RELAY_WORKSPACE=str(self.b.pk)).json()
        self.assertEqual(b["role"], "viewer")
        self.assertEqual(b["rows"][0]["branch"], "b")
        self.assertEqual(self.client.get(INBOX).json()["workspaceId"], self.a.pk)
        for key in (self.c.pk, "-1", "bad", "0", str(2**120)):
            self.assertEqual(
                self.client.get(INBOX, HTTP_X_RELAY_WORKSPACE=str(key)).status_code, 403
            )
        self.assertEqual(
            self.client.get(
                "/api/v1/incidents/" + str(b["rows"][0]["id"]),
                HTTP_X_RELAY_WORKSPACE=str(self.a.pk),
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.post(
                TEAM, {"operation": "add"}, content_type="application/json"
            ).status_code,
            403,
        )

    def test_no_self_promotion_or_cross_workspace_grants(self):
        self.assertEqual(self.post("add", username="handler", role="manager").status_code, 400)
        self.assertEqual(
            self.post("add", self.b, username="handler", role="operator").status_code, 403
        )
        self.assertEqual(
            self.post("add", self.c, username="handler", role="operator").status_code, 403
        )
        self.assertEqual(self.post("suspend", id=self.manager.id, version=1).status_code, 403)
        self.assertEqual(self.post("suspend", id=self.viewer.id, version=1).status_code, 409)
        self.assertEqual(self.post("add", username="missing", role="operator").status_code, 400)
        self.assertFalse(Membership.objects.filter(user=self.staff).exists())

    def test_grant_downgrade_suspend_restore_and_audit(self):
        member = self.post("add", username="handler", role="operator").json()
        ident = member["id"]
        self.assertEqual(self.post("add", username="handler", role="operator").status_code, 400)
        row = self.a.enquiry_set.get()
        case = Incident.objects.create(enquiry=row, owner="handler", status="open")
        rule = RoutingRule.objects.create(
            workspace=self.a,
            outcome="missing",
            name="Dispatch",
            owner="handler",
            minutes=10,
            priority="high",
        )
        changed = self.post("role", id=ident, role="viewer", version=1).json()
        self.assertEqual((changed["released"], changed["paused"]), (1, 1))
        case.refresh_from_db()
        rule.refresh_from_db()
        self.assertFalse(case.owner)
        self.assertFalse(rule.enabled)
        self.assertEqual(self.post("suspend", id=ident, version=1).status_code, 409)
        self.assertEqual(self.post("suspend", id=ident, version=2).status_code, 200)
        self.client.force_login(self.staff)
        self.assertEqual(self.client.get(INBOX).status_code, 403)
        self.client.force_login(self.person)
        self.assertEqual(self.post("restore", id=ident, version=3).status_code, 200)
        self.assertEqual(self.a.events.count(), 4)
        self.client.force_login(self.staff)
        self.assertEqual(self.client.get(INBOX).json()["role"], "viewer")
        self.assertNotIn("Beta", str(self.client.get(TEAM).json()))

    def test_cli_user_can_join_two_live_workspaces(self):
        for source in ("a", "b"):
            call_command("enroll", "handler", source=source, role="operator", stdout=StringIO())
        self.assertEqual(Membership.objects.filter(user=self.staff).count(), 2)
        self.manager.active = False
        self.manager.save()
        self.assertEqual(
            self.client.get(INBOX, HTTP_X_RELAY_WORKSPACE=str(self.a.pk)).status_code, 403
        )


class DemoTeamTests(TestCase):
    def test_demo_team_is_read_only(self):
        self.client.post("/api/v1/demo/runs")
        self.assertEqual(len(self.client.get(TEAM).json()["members"]), 2)
        self.assertEqual(
            self.client.post(
                TEAM, {"operation": "add"}, content_type="application/json"
            ).status_code,
            403,
        )
        self.assertFalse(self.client.get(INBOX).json()["workspaces"])
