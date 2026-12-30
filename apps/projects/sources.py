"""Read only allowlisted build metadata or text deposited by the local Fielddesk client."""

import hashlib
import json
import os
import re
import tempfile
from pathlib import Path

from django.conf import settings
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from apps.builds.models import Build
from apps.builds.services import visible
from apps.verification.errors import Stale

from .invoices import verify_invoice


def folder():
    root = (
        settings.RELAY_EXAMPLE_HOME
        if settings.RELAY_EXAMPLES
        else Path(settings.BASE_DIR) / ".relay-personal"
    )
    return root / "fielddesk"


def check(condition, message):
    if not condition:
        raise ValidationError({"detail": message})


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def build_list(ws):
    return (
        Build.objects.filter(watch__in=visible(ws), inspected__isnull=False)
        .select_related("watch")
        .order_by("-updated")
    )


def items(ws):
    result = [
        {
            "project": "devops",
            "id": str(b.pk),
            "label": f"{b.watch.repo} · #{b.number}.{b.attempt} · {b.conclusion or b.state}",
        }
        for b in build_list(ws)[:75]
    ]
    return result + fielddesk_items()


def fielddesk_items():
    result = []
    paths = (p for p in folder().glob("*.json") if not p.is_symlink() and p.is_file())
    for path in sorted(paths, key=lambda p: p.stat().st_mtime_ns, reverse=True)[:100]:
        try:
            x = read(path.stem)
        except (ValidationError, OSError):
            continue
        result.append(
            {
                "project": x["project"],
                "id": path.stem,
                "label": path.stem,
                "reviewed": path.with_suffix(".result").is_file(),
            }
        )
    return result


def read(key):
    check(isinstance(key, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", key), "Invalid request ID.")
    path = folder() / (key + ".json")
    check(
        not folder().is_symlink() and not path.is_symlink() and path.is_file(),
        "Missing Fielddesk request.",
    )
    try:
        with path.open("rb") as handle:
            x = json.loads(handle.read(40000))
        check(
            isinstance(x, dict)
            and x.get("project") in ("support", "invoice")
            and isinstance(x.get("text"), str)
            and 0 < len(x["text"]) <= 6000,
            "Invalid Fielddesk request.",
        )
    except (ValueError, RecursionError, OSError):
        raise ValidationError({"detail": "Unreadable Fielddesk request."}) from None
    return {"project": x["project"], "text": x["text"]}


def pinned_requests(ws, keys):
    return {
        label[3:]: fingerprint
        for label, fingerprint in ws.enquiry_set.filter(
            run="fielddesk", external_id__in=["FD-" + key for key in keys]
        ).values_list("external_id", "source_digest")
    }


def ensure_unchanged(ws, key, request, *, returning=False):
    original = pinned_requests(ws, [key]).get(key)
    if original and original != digest([request["project"], request["text"]]):
        message = "The original request changed. Copy it into a new request before processing."
        if returning:
            raise Stale(message)
        raise ValidationError({"detail": message})


def source(ws, project, key, text):
    if project == "devops":
        # References only the stripped, saved SDK observation in this owner's workspace.
        # A client run never authorizes a GitHub query.
        if isinstance(key, str) and re.fullmatch(r"client-[0-9]{1,18}", key):
            from apps.gateway.records import metadata
            from apps.workspaces.personal import ACTOR

            run = get_object_or_404(
                ws.project_runs.filter(
                    actor=ACTOR,
                    project="devops",
                    invocation__grant__workspace=ws,
                    invocation__grant__target="devops",
                    invocation__delivery__isnull=False,
                ),
                pk=int(key[7:]),
            )
            data = metadata(json.dumps(run.report["evidence"]))
            return None, data, f"Client build · trace #{run.id}", digest([key, data])
        check(
            isinstance(key, str) and re.fullmatch("[0-9]{1,18}", key),
            "Read jobs for a build in Build monitor first.",
        )
        b = get_object_or_404(build_list(ws), pk=int(key))
        # Keep repository identity, commit, script names and log text local.
        data = {
            "result": b.conclusion or b.state,
            "jobs": [
                {
                    "number": i,
                    "result": job["conclusion"],
                    "failed_steps": [
                        n for n, s in enumerate(job["steps"], 1) if s["conclusion"] == "failure"
                    ],
                }
                for i, job in enumerate(b.jobs[:32], 1)
            ],
        }
        return b.watch, data, f"Build #{b.number}.{b.attempt}", digest([key, data])
    if key:
        x = read(key)
        ensure_unchanged(ws, key, x)
        check(project == x["project"], "Choose the matching project.")
        text = x["text"]
    check(
        isinstance(text, str) and text.strip() and len(text) <= 6000,
        "Provide up to 6,000 characters of text.",
    )
    return None, {"text": text}, key or "Manual input", digest([project, text])


def eligible_for_return(run, data):
    """Recheck pending invoices against the same source before a first write."""
    return run.report["passed"] and (
        run.project != "invoice" or all(verify_invoice(data["text"], run.report["output"]).values())
    )


def deliver(run):
    check(
        run.project in ("support", "invoice")
        and run.source != "Manual input"
        and not run.source.startswith("Client · ")
        and run.report["passed"],
        "Only checked Fielddesk outputs can be returned.",
    )
    x = read(run.source)
    ensure_unchanged(run.workspace, run.source, x, returning=True)
    if digest([x["project"], x["text"]]) != run.report.get("source_digest", run.signature):
        raise Stale("Source changed. Inspect and run again.")
    check(
        eligible_for_return(run, x),
        "Invoice failed current checks. Inspect a new source revision.",
    )
    path = folder() / (run.source + ".result")
    body = {
        "run": run.pk,
        "project": run.project,
        "output": run.report["output"],
        "status": "reviewed draft",
    }
    with tempfile.NamedTemporaryFile("w", dir=folder(), delete=False) as tmp:
        json.dump(body, tmp)
    try:
        try:
            os.link(tmp.name, path)
        except FileExistsError:
            if path.is_symlink() or path.read_bytes() != Path(tmp.name).read_bytes():
                raise Stale("Another draft was already returned. Submit a new request.")
        check(path.read_bytes() == Path(tmp.name).read_bytes(), "Read-back failed.")
    finally:
        Path(tmp.name).unlink(missing_ok=True)
    return {"verified": True, "run": run.pk}
