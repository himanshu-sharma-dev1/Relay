"""First-run fixtures for the isolated example profile. Never opens personal data."""

import json
from datetime import timedelta
from pathlib import Path

import httpx
from django.conf import settings
from django.db import transaction
from django.test import Client
from django.utils import timezone

from apps.builds import services
from apps.gateway import access, records
from apps.projects import contracts, execution, fielddesk, handoffs, registry, sources
from apps.workspaces.models import Workspace
from apps.workspaces.personal import ACTOR
from examples.connected.fixtures import REPO, TICKETS, builds
from scripts.live import account

AGENTS = {
    "support": ("Fielddesk Support", "Parcel support", "assistant"),
    "devops": ("DevOps Copilot", "Attempt analyst", "devops"),
    "invoice": ("Document Intelligence", "Invoice reader", "invoice"),
}


def guard(home):
    if (
        not settings.RELAY_EXAMPLES
        or not settings.RELAY_PERSONAL
        or settings.DEMO
        or settings.RELAY_GEMINI_KEY
        or settings.RELAY_ACTIONS_TOKEN
        or Path(settings.DATABASES["default"]["NAME"]).parent != home
        or sources.folder().parent != home
    ):
        raise SystemExit("Fixtures require an isolated practice workspace.")


class Session:
    def __init__(self):
        self.client = Client(HTTP_HOST=f"127.0.0.1:{settings.RELAY_EXAMPLE_PORT}")
        self.client.force_login(account())

    def inspected(self, route, op, preview="preview", **args):
        review = self.call(route, preview, **args)
        return self.call(route, op, signature=review["signature"], **args)

    def call(self, route, op, **args):
        body = {"op": op, **args} if op else args
        response = self.client.post("/api/v1/" + route, body, content_type="application/json")
        if response.status_code not in (200, 201, 202):
            detail = (
                response.data.get("detail", "")
                if isinstance(getattr(response, "data", None), dict)
                else ""
            )
            raise RuntimeError(
                f"Example {route} {op} failed ({response.status_code}). {str(detail)[:160]}"
            )
        return response.json()


def setup_agents(ws, session):
    session.call("starter", "install")
    book = ws.reference_docs.get(title="Fielddesk handbook")
    keys = {}
    for kind, (app_name, agent_name, project) in AGENTS.items():
        options = {}
        if kind == "support":
            options = {"fields": ["team"], "documents": [book.pk], "tools": ["knowledge", "orders"]}
        saved = registry.save(
            ws,
            {
                "name": agent_name,
                "project": project,
                "judge": True,
                **options,
                "prompt": contracts.PROMPTS[project]
                if kind != "support"
                else "Use the handbook to ground a help desk response. For a damaged parcel request an order ID and a photo within five days. Use Billing for a duplicate payment and ask for an invoice reference. Never promise payment or a refund. Name the team.",
            },
        )
        session.call("registry", "publish", revision=saved["id"])
        app = ws.client_apps.create(name=app_name, environment="test")
        keys[kind] = {}
        for permission in ("invoke", "ingest"):
            details = {
                "name": app_name + " · " + ("invoke" if permission == "invoke" else "traces"),
                "kind": permission,
                "application": app.pk,
            }
            if permission == "invoke":
                details.update(target=kind, revision=saved["id"])
            keys[kind][permission] = access.issue(ws, details).data["secret"]
    return keys


def sources_and_builds(ws):
    monitor = services.sync(ws, ACTOR, REPO)
    for build in monitor.builds.all():
        services.inspect(ws, build)
        if build.number == 81 and build.attempt == 1:
            services.review(
                ws,
                ACTOR,
                build,
                {
                    "state": "investigating",
                    "version": build.version,
                    "note": "Practice · compare step 3 against the second attempt.",
                },
            )
            task = execution.inspect(ws, ACTOR, {"project": "devops", "key": str(build.id)})
            execution.process(
                ws, ACTOR, task, {"key": str(build.id), "remember": True, "judge": True}
            )
    fielddesk.examples(ws)
    for i in range(1, 5):
        source = "sample-" + str(i)
        data = sources.read(source)
        task = execution.inspect(ws, ACTOR, {"project": data["project"], "key": source})
        run = execution.process(ws, ACTOR, task, {"key": source, "judge": True, "remember": True})
        if run.report["passed"] != (i < 4):
            raise RuntimeError(f"Unexpected practice verdict for {source}.")
        if i < 4:
            sources.deliver(run)
    # One synthetic handoff was submitted ten minutes ago. Exercise the
    # actual missing-outcome rule only after the verification deadline.
    overdue = ws.enquiry_set.get(external_id="FD-sample-4")
    overdue.submitted_at = timezone.now() - timedelta(minutes=10)
    overdue.save(update_fields=["submitted_at"])
    handoffs.sync(ws)
    if overdue.incident.owner != ACTOR:
        raise RuntimeError("Missing example did not reach the assigned queue.")


def initialize(home):
    guard(home)
    file = home / "clients.json"
    ws = Workspace.objects.get(source="engineering")
    if file.exists():
        if file.is_symlink() or file.stat().st_mode & 0o077:
            raise SystemExit("Use private practice client settings.")
        if not ws.grants.exists():
            raise SystemExit("The practice client settings do not match this database.")
        return json.loads(file.read_text())
    if ws.grants.exists() or ws.custom_agents.exists() or (home / "clients").exists():
        raise SystemExit("Practice data exists. Refusing to replace any client keys or records.")
    session = Session()
    with transaction.atomic():
        ws.name = "Relay practice"
        ws.save(update_fields=["name"])
        keys = setup_agents(ws, session)
        sources_and_builds(ws)
        with file.open("x") as handle:
            json.dump(keys, handle)
    return keys


def client_request(kind, op, source):
    origin = f"http://127.0.0.1:{records.PORTS[kind]}"
    with httpx.Client(timeout=40, trust_env=False) as http:
        r = http.post(
            origin + "/api/action",
            headers={"Origin": origin},
            json={"op": op, "id": source, "version": 1},
        )
        if not r.is_success:
            raise RuntimeError(f"Example {kind} {op} failed for {source} (HTTP {r.status_code}).")
        return r.json()


def fixtures():
    # Only these exact invented sources qualify for the first-launch demonstration.
    support = {key: text for key, _, text in TICKETS}
    runs = {key: text for key, _, text, _ in builds()}
    invoices = {
        f"IV-{key}": f"Invoice IV-{key}\nCurrency {currency}\nSubtotal 215.00\nTax {tax}\nTotal {total}"
        for key, tax, total, currency in [
            (225, "10.00", "225.00", "USD"),
            (275, "10.00", "275.00", "USD"),
            (315, "illegible", "225.00", "USD"),
            (408, "10.00", "225.00", "CAD"),
        ]
    }
    yield "support", support, {"FD-104": "verified", "FD-205": "review", "FD-356": "held"}
    yield (
        "devops",
        runs,
        {"demo-86081-1": "verified", "demo-86081-2": "review", "demo-86082-1": "held"},
    )
    yield (
        "invoice",
        invoices,
        {"IV-225": "verified", "IV-275": "held", "IV-315": "held", "IV-408": "held"},
    )


def connect(home, keys):
    from relay_sdk import Client as SDK

    guard(home)
    complete = home / "connected"
    if not complete.exists():
        session = Session()
        for kind, texts, cases in fixtures():
            for grant in keys[kind].values():
                SDK(grant, port=settings.RELAY_EXAMPLE_PORT).status()
            for source, expected in cases.items():
                live = records.read(kind, source)
                if not live or live["source"] != {
                    "id": source,
                    "version": 1,
                    "text": texts[source],
                }:
                    raise RuntimeError(f"Practice source changed or unavailable at {source}.")
                item = client_request(kind, "generate", source)
                returned = item["result"]["delivery"]
                if expected == "verified" and returned["state"] == "review":
                    preview = session.call("returns", "preview", id=returned["id"])
                    session.call(
                        "returns",
                        "approve",
                        id=returned["id"],
                        signature=preview["signature"],
                        reason="Scripted example approval for the original practice fixture.",
                    )
                if expected == "verified":
                    item = client_request(kind, "collect", source)
                if item["result"]["delivery"]["state"] != expected or not item["trace"]:
                    raise RuntimeError(
                        f"Unexpected practice return for {source}. Check result and telemetry."
                    )
                client_request(kind, "recover", source)
        ws = Workspace.objects.get(source="engineering")
        for run in ws.project_runs.filter(invocation__delivery__state="held"):
            session.call("assessments", "save", run=run.id)
        complete.write_text(timezone.now().isoformat())
