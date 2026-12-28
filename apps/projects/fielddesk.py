"""Browser client for the shared Fielddesk spool. The separate CLI uses the same files."""

import json
import os
import tempfile
from uuid import uuid4

from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from . import sources
from .access import history_for, owner
from .sources import check, digest
from .views import serialize


def submit(body):
    check(isinstance(body, dict) and body.get("op") == "submit", "Submit a new request.")
    project = body.get("project")
    text = body.get("text")
    check(project in ("support", "invoice"), "Choose a ticket or invoice.")
    check(
        isinstance(text, str) and 0 < len(text.strip()) <= 6000,
        "Use up to 6,000 characters of source text.",
    )
    folder = sources.folder()
    check(not folder.is_symlink(), "Fielddesk is unavailable.")
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    key = uuid4().hex[:12]
    with tempfile.NamedTemporaryFile(mode="w", dir=folder) as handle:
        json.dump({"project": project, "text": text}, handle)
        handle.flush()
        os.link(handle.name, folder / (key + ".json"))
    return {"id": key, "project": project}


def receipt(key):
    path = sources.folder() / (key + ".result")
    if path.is_symlink():
        return False
    if not path.exists():
        return None
    try:
        with path.open("rb") as handle:
            value = json.loads(handle.read(64000))
            return value if isinstance(value, dict) and type(value.get("run")) is int else False
    except (ValueError, OSError, RecursionError):
        return False


def describe(key, history, detail=False):
    data = sources.read(key)
    signature = digest([data["project"], data["text"]])
    complete = receipt(key)
    runs = [
        r
        for r in history
        if r.project == data["project"] and r.report.get("source_digest", r.signature) == signature
    ]
    result = None
    if complete is not None:
        run = next((r for r in runs if complete and r.pk == complete["run"]), None)
        if (
            run
            and run.report["passed"]
            and complete
            == {
                "run": run.pk,
                "project": run.project,
                "status": "reviewed draft",
                "output": run.report["output"],
            }
        ):
            result = complete
        state = "verified" if result else "conflict"
    elif not runs:
        state = "queued"
    else:
        state = "ready" if runs[0].report["passed"] else "blocked"
    row = {
        "id": key,
        "project": data["project"],
        "summary": data["text"].splitlines()[0][:96],
        "state": state,
        "attempts": len(runs),
    }
    if detail:
        row.update(text=data["text"], receipt=result, runs=[serialize(r) for r in runs[:20]])
    return row


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def fielddesk(request):
    ws, actor = owner(request)
    if request.method == "POST":
        return Response(submit(request.data))
    key = request.query_params.get("key")
    history = history_for(ws, actor)
    if key is not None:
        return Response(describe(key, history.filter(source=key), True))
    return Response({"items": listing(history)})


def listing(history):
    index = [item["id"] for item in sources.fielddesk_items()]
    selected = {key: [] for key in index}
    for run in history.filter(source__in=index):
        selected[run.source].append(run)
    return [describe(key, selected[key]) for key in index]
