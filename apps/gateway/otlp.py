"""Local OTLP/HTTP trace receiver. Discard unapproved fields before persistence."""

from collections import defaultdict

from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from google.protobuf.message import DecodeError
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import (
    ExportTraceServiceRequest,
    ExportTraceServiceResponse,
)
from opentelemetry.proto.trace.v1.trace_pb2 import Status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.exceptions import PermissionDenied, UnsupportedMediaType, ValidationError
from rest_framework.permissions import AllowAny

from apps.projects.sources import check
from apps.verification.errors import Stale

from . import telemetry
from .access import authenticate

MEDIA = "application/x-protobuf"


def attributes(span):
    fields = {item.key: item.value for item in span.attributes}

    def text(key):
        return fields[key].string_value if key in fields else ""

    def count(key):
        if key in fields and fields[key].WhichOneof("value") == "int_value":
            return fields[key].int_value

    op = text("gen_ai.operation.name")
    model = text("gen_ai.response.model") or text("gen_ai.request.model")
    if op == "execute_tool":
        return {"kind": "tool"}
    if op in ("retrieval", "embeddings"):
        return {"kind": "retrieval"}
    if op in ("create_agent", "invoke_agent"):
        return {"kind": "chain"}
    if model or op in ("chat", "text_completion", "generate_content"):
        return {
            "kind": "model",
            "model": telemetry.label(model or "unknown"),
            "input": count("gen_ai.usage.input_tokens"),
            "output": count("gen_ai.usage.output_tokens"),
        }
    if "http.request.method" in fields or "http.method" in fields:
        status = count("http.response.status_code") or count("http.status_code")
        return {"kind": "http", **({"status": status} if status else {})}
    return {"kind": "chain" if not span.parent_span_id else "step"}


def fragment(s):
    check(
        len(s.trace_id) == 16
        and any(s.trace_id)
        and len(s.span_id) == 8
        and any(s.span_id)
        and len(s.parent_span_id) in (0, 8),
        "Invalid trace or span ID.",
    )
    check(
        0 < s.start_time_unix_nano <= s.end_time_unix_nano,
        "Provide ordered, nonzero span timestamps.",
    )
    return {
        "begin": s.start_time_unix_nano,
        "end": s.end_time_unix_nano,
        "ancestor": s.parent_span_id.hex() if any(s.parent_span_id) else "",
        "name": telemetry.label(s.name),
        "failed": s.status.code == Status.STATUS_CODE_ERROR,
        **attributes(s),
    }


def tree(rows):
    origin = min(x["begin"] for x in rows.values())
    ms = telemetry.duration((max(x["end"] for x in rows.values()) - origin) / 1e6)
    ordered = []
    positions = {}
    visiting = set()

    def visit(key):
        if key in positions:
            return positions[key]
        check(key not in visiting, "A span cannot be its own ancestor.")
        visiting.add(key)
        entry = rows[key]
        parent = entry["ancestor"]
        body = {k: v for k, v in entry.items() if k not in ("begin", "end", "ancestor")}
        body["parent"] = visit(parent) if parent in rows else None
        body["start"] = (entry["begin"] - origin) / 1e6
        body["ms"] = (entry["end"] - entry["begin"]) / 1e6
        positions[key] = len(ordered)
        ordered.append(telemetry.span(body, positions[key], ms))
        visiting.remove(key)
        return positions[key]

    for key in sorted(rows, key=lambda k: (rows[k]["begin"], k)):
        visit(key)
    return {
        "name": ordered[0]["name"],
        "format": "otlp",
        "spans": ordered,
        "ms": ms,
        "incomplete": any(x["ancestor"] and x["ancestor"] not in rows for x in rows.values()),
        "failed": any(x["failed"] for x in ordered),
    }


def merge(grant, key, items):
    trace, created = grant.traces.select_for_update().get_or_create(
        grant=grant, trace_id=key, defaults={"payload": {}}
    )
    if not created and trace.payload.get("format") != "otlp":
        raise Stale("This trace ID already belongs to a different submission.")
    added = False
    for span_id, entry in items:
        if span_id in trace.fragments and trace.fragments[span_id] != entry:
            raise Stale("A span ID was reused with different evidence.")
        added |= span_id not in trace.fragments
        trace.fragments[span_id] = entry
    if not added:
        return
    check(len(trace.fragments) <= 150, "A trace can contain up to 150 spans.")
    trace.payload = tree(trace.fragments)
    trace.save(update_fields=["payload", "fragments"])
    trace.changes.create()


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def traces(request):
    grant = authenticate(request)
    if grant.kind != "ingest":
        raise PermissionDenied("Use a trace key.")
    if (
        request.content_type != MEDIA
        or request.headers.get("Content-Encoding", "identity") != "identity"
    ):
        raise UnsupportedMediaType(
            request.content_type, detail="Send uncompressed OTLP HTTP protobuf."
        )
    try:
        batch = ExportTraceServiceRequest.FromString(request.body)
    except DecodeError as exc:
        raise ValidationError("Invalid OTLP trace request.") from exc
    groups = defaultdict(list)
    size = 0
    for resource in batch.resource_spans:
        for scope in resource.scope_spans:
            for s in scope.spans:
                size += 1
                check(size <= 150, "Send no more than 150 spans per batch.")
                groups[s.trace_id.hex()].append((s.span_id.hex(), fragment(s)))
    with transaction.atomic():
        for key, items in sorted(groups.items()):
            merge(grant, key, items)
        grant.last_used = timezone.now()
        grant.save(update_fields=["last_used"])
    return HttpResponse(ExportTraceServiceResponse().SerializeToString(), content_type=MEDIA)
