"""Compare the on-disk return to the exact checked run and request."""

import json

from . import sources
from .sources import digest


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


def verified_read(key, data, history):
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
        state = "ready" if sources.eligible_for_return(runs[0], data) else "blocked"
    return state, result, runs
