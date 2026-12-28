"""Accept timing, routing and model usage. Do not accept arbitrary input bodies as metadata."""

import math
import re

from apps.projects.runtime import metrics
from apps.projects.sources import check
from apps.verification.errors import Stale

from .models import ExternalTrace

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
        <= {"name", "ms", "start", "kind", "parent", "failed", "input", "output", "model"},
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
    if kind == "model":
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


def accept(grant, body):
    check(set(body) <= {"name", "ms", "trace_id", "spans", "failed"}, "Send timing metadata only.")
    tid = identifier(body.get("trace_id"))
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
    trace, created = grant.traces.get_or_create(trace_id=tid, defaults={"payload": data})
    if not created and trace.payload != data:
        raise Stale("Trace ID already belongs to another payload.")
    return {"id": trace.id, "trace_id": trace.trace_id, "stored": True, "spans": len(spans)}


def recent(ws, grant=None):
    rows = ExternalTrace.objects.filter(grant__workspace=ws).select_related("grant")
    if grant:
        rows = rows.filter(grant=grant)
    return [
        {
            "id": x.pk,
            "trace_id": x.trace_id,
            "client": x.grant.name,
            "created": x.created,
            **x.payload,
        }
        for x in rows[:100]
    ]
