"""Map a permitted read to the minimum context an agent needs."""

import re
from collections import Counter
from time import monotonic

from apps.builds.models import Build
from apps.builds.services import visible

from . import sources
from .knowledge import retrieve


def read(ws, actor, revision, data, tool):
    started = monotonic()
    status = "ok"
    if tool == "knowledge":
        result = retrieve(ws, data.get("text") or revision.prompt, revision.config["documents"])
        data["references"] = result
    elif tool == "builds":
        statuses = (
            Build.objects.filter(watch__in=visible(ws))
            .order_by("-updated")
            .values_list("conclusion", flat=True)[:50]
        )
        result = dict(Counter(s or "running" for s in statuses))
        data["recent_builds"] = result
    elif tool == "queue":
        result = dict(Counter(x["project"] for x in sources.fielddesk_items() if not x["reviewed"]))
        data["open_requests"] = result
    else:
        from .toolbox import execute

        match = re.search(r"\bPKG-[0-9]{3}\b", data.get("text", ""))
        result = {}
        if match:
            event = execute(ws, actor, tool, {"reference": match[0]})
            result = event["result"]
            status = event["status"]
        data["order_status"] = result or {"unavailable": status if match else "reference_required"}
    if status == "ok" and not result:
        status = "empty"
    return {
        "label": "Read " + tool,
        "ms": round((monotonic() - started) * 1000, 2),
        "tool": tool,
        "status": status,
    }
