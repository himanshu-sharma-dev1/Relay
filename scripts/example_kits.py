"""Exercise extracted SDK starters outside the checkout, only on disposable fixtures."""

import io
import json
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from django.conf import settings

from apps.gateway import access
from apps.workspaces.models import Workspace
from scripts.example_data import Session, guard


def exercise(home, keys, environment):
    guard(home)
    if settings.RELAY_EXAMPLE_PORT != 11655:
        raise RuntimeError("Starter exercise requires the disposable example profile.")
    ws = Workspace.objects.get(source="engineering")
    app = ws.client_apps.get(name="Fielddesk Support")
    version = ws.custom_agents.get(name="Parcel support").published
    grant = access.issue(
        ws,
        {
            "application": app.id,
            "name": "Temporary test client",
            "kind": "invoke",
            "revision": version.id,
        },
    ).data
    session = Session()
    for lang, command in [
        ("python", [sys.executable, "start.py"]),
        ("node", ["node", "start.mjs"]),
    ]:
        response = session.client.get(
            "/api/v1/developer/starter", {"application": app.id, "language": lang}
        )
        if response.status_code != 200:
            raise RuntimeError("Missing example archive.")
        with tempfile.TemporaryDirectory() as folder:
            with zipfile.ZipFile(io.BytesIO(response.content)) as bundle:
                bundle.extractall(folder)

            def run(
                *args,
                trace="support",
                fail=False,
                text="What photo do I need for damaged parcel PKG-104?",
            ):
                result = subprocess.run(
                    [*command, *args],
                    cwd=Path(folder),
                    timeout=30,
                    env=dict(
                        environment,
                        RELAY_TRACE_KEY=keys[trace]["ingest"],
                        RELAY_CLIENT_KEY=grant["secret"],
                    ),
                    text=True,
                    capture_output=True,
                    input=text,
                )
                if fail:
                    if result.returncode == 0:
                        raise RuntimeError("The starter accepted an invalid scope or input.")
                    return []
                if result.returncode:
                    raise RuntimeError(
                        f"Starter {lang} {args[0]} failed with code {result.returncode}."
                    )
                return [json.loads(line) for line in result.stdout.splitlines()]

            before = ws.project_runs.count()
            run("trace", trace="invoice", fail=True)
            run("invoke", "too-long-" + lang, fail=True, text="valid" + " " * 6000 + "more")
            trace = run("trace")
            if trace[-1]["spans"] != 4 or before != ws.project_runs.count():
                raise RuntimeError("The starter trace must use four spans and zero model calls.")
            key = "kit-" + lang + "-1"
            answer = run("invoke", key)
            recovered = run("receipt", key)
            retry = run("invoke", key)
            saved = ws.grants.get(pk=grant["id"]).requests.get(request_id=key)
            if (
                not answer[0]["practice"]
                or saved.reads != 3
                or saved.replays != 1
                or saved.run_id != answer[1]["run"]
                or saved.run_id != recovered[0]["run"]
                or saved.run_id != retry[1]["run"]
                or saved.reported_traces.count() != 2
                or ws.project_runs.count() != before + 1
            ):
                raise RuntimeError("Receipt, trace or replay did not match.")
            print(
                f"Starter · {lang} trace, scripted invocation, read, replay and scope rejection passed",
                flush=True,
            )
