"""Accept timing, routing and model usage. Do not accept arbitrary input bodies as metadata."""

import math
import re

from django.db import transaction

from apps.projects.runtime import metrics
from apps.projects.sources import check
from apps.verification.errors import Stale

from .data_checks import link_latest
from .models import ExternalTrace, Invocation

KINDS = ("chain", "tool", "model", "retrieval", "check", "http", "step")


def identifier(value):
    check(
        isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_.:-]{1,96}", value),
        "Use a short request or trace ID.",
    )
    return value


def label(value):
    check(
        isinstance(value, str) and 0 < len(value.strip()) <= 96 and value.isprintable(),
        "Use short, printable names without credentials.",
    )
    return value.strip()


def duration(value):
    check(
        type(value) in (int, float) and 0 <= value <= 86_400_000 and math.isfinite(value),
        "Use a duration in milliseconds.",
    )
    return round(value, 3)


def span(item, index, elapsed):
    check(
        isinstance(item, dict)
        and set(item)
        <= {
            "name",
            "ms",
            "start",
            "kind",
            "parent",
            "failed",
            "input",
            "output",
            "model",
            "status",
            "first_token_ms",
            "cached",
            "reasoning",
            "attempt",
            "error",
            "node",
        },
        "Provide only approved span fields.",
    )
    kind = item.get("kind", "step")
    check(kind in KINDS, "Unknown span kind.")
    parent = item.get("parent")
    check(
        parent is None or type(parent) is int and 0 <= parent < index,
        "Parent must precede its child.",
    )
    start = duration(item.get("start", 0))
    ms = duration(item.get("ms"))
    check(ms + start <= elapsed + 1, "Span is outside the trace duration.")
    data = {
        "name": label(item.get("name")),
        "kind": kind,
        "ms": ms,
        "start": start,
        "parent": parent,
        "failed": item.get("failed") is True,
    }
    if "attempt" in item:
        check(
            type(item["attempt"]) is int and 1 <= item["attempt"] <= 999, "Use an attempt number."
        )
        data["attempt"] = item["attempt"]
    if "node" in item:
        data["node"] = identifier(item["node"])
    if "error" in item:
        check(
            item["error"]
            in (
                "timeout",
                "cancelled",
                "denied",
                "transport",
                "invalid",
                "provider",
                "tool",
                "unknown",
            ),
            "Choose an error category.",
        )
        data.update(error=item["error"], failed=True)
    if "status" in item:
        check(
            kind == "http" and type(item["status"]) is int and 100 <= item["status"] <= 599,
            "Provide an HTTP status.",
        )
        data.update(status=item["status"], failed=data["failed"] or item["status"] >= 400)
    if kind == "model":
        if "first_token_ms" in item:
            first = duration(item["first_token_ms"])
            check(first <= ms + 1, "First token arrived outside the model span.")
            data["first_token_ms"] = first
        for key in ("cached", "reasoning"):
            if key in item:
                check(
                    type(item[key]) is int and 0 <= item[key] <= 100000000,
                    "Use integer token counts.",
                )
                data[key] = item[key]
        model = label(item.get("model", "unknown"))
        incoming, outgoing = item.get("input"), item.get("output")
        check(
            all(x is None or type(x) is int and 0 <= x <= 100000000 for x in (incoming, outgoing)),
            "Use integer token counts.",
        )
        data.update(
            model=model,
            **metrics(model, {"prompt_tokens": incoming, "completion_tokens": outgoing}),
        )
    return data


def context(grant, body):
    extra = {k: identifier(body[k]) for k in ("session_id", "correlation_id") if k in body}
    if "invocation" in body:
        pk = body["invocation"]
        check(
            grant.application_id
            and type(pk) is int
            and 0 < pk < 2**63
            and extra.get("correlation_id"),
            "Link an invocation with an assigned app and correlation ID.",
        )
        job = Invocation.objects.filter(
            pk=pk,
            grant__workspace_id=grant.workspace_id,
            grant__application_id=grant.application_id,
            correlation_id=extra["correlation_id"],
            session_id=extra.get("session_id", ""),
            run__isnull=False,
        ).first()
        check(
            job is not None,
            "The invocation does not match this application, correlation and session.",
        )
        extra["invocation_id"] = pk
    return extra


@transaction.atomic
def accept(grant, body):
    check(
        set(body)
        <= {
            "name",
            "ms",
            "trace_id",
            "spans",
            "failed",
            "session_id",
            "correlation_id",
            "invocation",
        },
        "Send timing metadata only.",
    )
    tid = identifier(body.get("trace_id"))
    link = context(grant, body)
    ms = duration(body.get("ms"))
    events = body.get("spans")
    check(isinstance(events, list) and 1 <= len(events) <= 150, "Send 1–150 spans.")
    spans = [span(event, n, ms) for n, event in enumerate(events)]
    data = {
        "name": label(body.get("name")),
        "ms": ms,
        "spans": spans,
        "failed": body.get("failed") is True or any(s["failed"] for s in spans),
    }
    trace, created = grant.traces.get_or_create(trace_id=tid, defaults={"payload": data, **link})
    if created:
        trace.changes.create()
    if not created and (
        trace.payload != data
        or (trace.invocation_id, trace.session_id, trace.correlation_id)
        != (link.get("invocation_id"), link.get("session_id", ""), link.get("correlation_id", ""))
    ):
        raise Stale("Trace ID already belongs to another payload.")
    return {"id": trace.id, "trace_id": trace.trace_id, "stored": True, "spans": len(spans)}


def present(x):
    job = x.invocation
    return {
        "id": x.pk,
        "trace_id": x.trace_id,
        "client": x.grant.name,
        "application": x.grant.application_id,
        "session_id": x.session_id,
        "correlation_id": x.correlation_id,
        "invocation": x.invocation_id,
        "run": job.run_id if job else None,
        "reads": job.reads if job else 0,
        "replays": job.replays if job else 0,
        "created": x.created,
        **x.payload,
    }


def recent(ws, grant=None):
    rows = ExternalTrace.objects.filter(grant__workspace=ws).select_related("grant", "invocation")
    if grant:
        rows = rows.filter(grant=grant)
    return link_latest(ws, [present(x) for x in rows[:100]])
