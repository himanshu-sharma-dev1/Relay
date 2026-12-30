"""Check four actual downloads in an isolated local n8n CLI with disposable credentials."""

import json
import subprocess

from django.conf import settings

from apps.gateway import access
from apps.workflows.models import Edition
from apps.workspaces.models import Workspace
from scripts.example_data import Session, guard


def exercise_n8n(home, binary, env):
    guard(home)
    if settings.RELAY_EXAMPLE_PORT != 11655:
        raise RuntimeError("n8n exercise requires the disposable profile.")
    work = home / "manual"
    work.mkdir(mode=0o700)
    environment = dict(
        env,
        HOME=str(work),
        N8N_USER_FOLDER=str(work),
        N8N_HOST="127.0.0.1",
        N8N_LISTEN_ADDRESS="127.0.0.1",
        N8N_PORT="15679",
        N8N_RUNNERS_BROKER_PORT="15680",
        N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS="true",
        N8N_DIAGNOSTICS_ENABLED="false",
        N8N_VERSION_NOTIFICATIONS_ENABLED="false",
        N8N_TEMPLATES_ENABLED="false",
        N8N_PERSONALIZATION_ENABLED="false",
        NO_PROXY="127.0.0.1,localhost",
    )

    def cli(*args):
        result = subprocess.run(
            [str(binary), *args],
            cwd=work,
            env=environment,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            timeout=60,
        )
        if result.returncode:
            # CLI diagnostics can contain response bodies. Never print credential data.
            raise RuntimeError(f"n8n {args[0]} failed (exit {result.returncode}).")

    ws = Workspace.objects.get(source="engineering")
    edition = Edition.objects.filter(workflow__workspace=ws, name="Webhook inbox").latest("id")
    trigger = Session().call("workflows", "enable", edition=edition.id)
    key = access.issue(
        ws,
        {
            "application": ws.client_apps.get(name="Fielddesk Support").id,
            "name": "Temporary n8n reader",
            "kind": "invoke",
            "revision": ws.custom_agents.get(name="Parcel support").published_id,
        },
    ).data
    app = ws.client_apps.get(name="FlightDesk")
    checker, tracer = (
        access.issue(ws, {"application": app.id, "kind": kind, "name": "n8n · " + kind}).data
        for kind in ("check", "ingest")
    )
    credentials = []
    workflows = []
    for name, secret, expected in (
        ("check", checker["secret"], ["sdk/check"]),
        ("traces", tracer["secret"], ["sdk/traces"]),
        ("intake", trigger["secret"], ["workflows/intake"]),
        ("agent", key["secret"], ["sdk/invoke", "sdk/receipt"]),
    ):
        graph = json.loads((home / (name + ".json")).read_text())
        nodes = graph["nodes"]
        endpoints = [f"http://127.0.0.1:11655/api/v1/{suffix}" for suffix in expected]
        if (
            graph.get("active") is not False
            or nodes[0]["type"] != "n8n-nodes-base.manualTrigger"
            or [node["parameters"]["url"] for node in nodes[1:]] != endpoints
            or any(node["type"] != "n8n-nodes-base.httpRequest" for node in nodes[1:])
        ):
            raise RuntimeError("Unexpected n8n manual export.")
        ref = {"name": "Practice " + name, "id": "RelayTestAuth" + name}
        credentials.append(
            {
                **ref,
                "type": "httpHeaderAuth",
                "data": {"name": "Authorization", "value": "Bearer " + secret},
            }
        )
        for node in nodes[1:]:
            node["credentials"] = {"httpHeaderAuth": ref}
        workflows.append({**graph, "id": "RelayExport" + name})
    path = work / "keys.json"
    try:
        path.write_text(json.dumps(credentials))
        cli("import:credentials", "--input=" + str(path))
    finally:
        path.unlink(missing_ok=True)
    path = work / "flows.json"
    path.write_text(json.dumps(workflows))
    cli("import:workflow", "--input=" + str(path))
    print("n8n · imported four inactive workflows in an isolated local profile", flush=True)
    before = ws.project_runs.count()
    cli("execute", "--id=RelayExportcheck")
    result = ws.grants.get(pk=checker["id"]).data_checks.get()
    if (
        result.fields
        != {"seat": "changed", "fare_cents": "match", "cabin": "missing", "upgrade": "extra"}
        or result.observed is not None
    ):
        raise RuntimeError("Unexpected n8n comparison.")
    cli("execute", "--id=RelayExporttraces")
    if ws.grants.get(pk=tracer["id"]).traces.get().payload["ms"] != 15:
        raise RuntimeError("The n8n trace was not received.")
    print("n8n · held the incorrect booking and posted a trace without inference", flush=True)
    cli("execute", "--id=RelayExportintake")
    queued = edition.executions.get(trigger_id=trigger["id"])
    if (
        queued.state != "ready"
        or queued.attempts.exists()
        or queued.source.get("reference") != "PKG-104"
        or ws.project_runs.count() != before
    ):
        raise RuntimeError("Intake must stop after queueing.")
    print("n8n · received a queued parcel request without inference", flush=True)
    cli("execute", "--id=RelayExportagent")
    job = ws.grants.get(pk=key["id"]).requests.get()
    if (
        job.reads != 1
        or job.session_id != "n8n-manual"
        or not job.run_id
        or not job.run.report["passed"]
        or ws.project_runs.count() != before + 1
    ):
        raise RuntimeError("The n8n client must read the scripted result once.")
    print("n8n · invoked one scripted agent and read the matching receipt", flush=True)
