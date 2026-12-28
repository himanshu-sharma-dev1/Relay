"""Browser client for the shared Fielddesk spool. The separate CLI uses the same files."""

import json
import os
import tempfile
from uuid import uuid4

from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from . import handoffs, sources
from .access import history_for, owner
from .receipts import verified_read
from .sources import check
from .views import serialize


def submit(body, key=None):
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
    key = key or uuid4().hex[:12]
    with tempfile.NamedTemporaryFile(mode="w", dir=folder) as handle:
        json.dump({"project": project, "text": text}, handle)
        handle.flush()
        os.link(handle.name, folder / (key + ".json"))
    return {"id": key, "project": project}


def examples(ws):
    from examples.fielddesk.desk import SAMPLES

    count = 0
    for i, (project, text) in enumerate(SAMPLES, 1):
        key = f"sample-{i}"
        if os.path.lexists(sources.folder() / (key + ".result")):
            continue
        try:
            submit({"op": "submit", "project": project, "text": text}, key)
        except FileExistsError:
            continue
        count += 1
    if handoffs.enabled(ws):
        handoffs.sync(ws)
    return {"added": count}


def describe(key, history, detail=False, original=None):
    data = sources.read(key)
    state, result, runs = verified_read(key, data, history)
    if original and original != sources.digest([data["project"], data["text"]]):
        state, result = "conflict", None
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
        if isinstance(request.data, dict) and request.data.get("op") == "sync":
            check(handoffs.enabled(ws), "Fielddesk monitoring needs the private local reader.")
            return Response(handoffs.sync(ws))
        if isinstance(request.data, dict) and request.data.get("op") == "examples":
            return Response(examples(ws))
        request_info = submit(request.data)
        handoffs.monitor(ws, request_info["id"])
        return Response(request_info)
    key = request.query_params.get("key")
    history = history_for(ws, actor)
    if key is not None:
        item = describe(
            key, history.filter(source=key), True, sources.pinned_requests(ws, [key]).get(key)
        )
        item["enquiry"] = handoffs.enquiry_id(ws, key)
        return Response(item)
    return Response({"items": listing(ws, history), "monitor": handoffs.enabled(ws)})


def listing(ws, history):
    index = [item["id"] for item in sources.fielddesk_items()]
    selected = {key: [] for key in index}
    for run in history.filter(source__in=index):
        selected[run.source].append(run)
    pinned = sources.pinned_requests(ws, index)
    return [describe(key, selected[key], original=pinned.get(key)) for key in index]
