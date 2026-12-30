"""Compare an external application's structured output without retaining the field values."""

import json
import re

from django.db import transaction
from django.db.models import F, Max
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.projects.access import owner
from apps.projects.sources import check
from apps.verification.errors import Stale

from .applications import find
from .models import DataCheck, ExternalTrace, TraceChange

FIELDS = re.compile(r"[A-Za-z_][A-Za-z0-9_.-]{0,63}")


def canonical(value):
    try:
        return json.dumps(value, separators=(",", ":"), sort_keys=True, allow_nan=False)
    except (ValueError, TypeError, RecursionError):
        raise ValidationError({"detail": "Provide finite JSON values."}) from None


def record(value):
    check(
        isinstance(value, dict) and len(value) <= 32 and all(FIELDS.fullmatch(k) for k in value),
        "Use up to 32 named fields. Start with a letter or underscore and use short field names.",
    )
    check(len(canonical(value)) <= 32000, "Each record must fit in 32 KB of JSON.")
    return value


def source(value):
    fields = record(value)
    check(fields, "Include a trusted reference field.")
    return fields


def parse_record(raw, name):
    """Reject duplicate keys and keep pasted JSON integers exact."""

    def unique(pairs):
        value = dict(pairs)
        check(len(value) == len(pairs), "The record contains a repeated JSON key.")
        return value

    check(isinstance(raw, str) and len(raw) <= 64000, "Paste two short JSON objects.")
    try:
        return json.loads(raw, object_pairs_hook=unique)
    except (ValueError, RecursionError):
        raise ValidationError({"detail": f"Check the JSON in the {name} box."}) from None


def preview(body):
    """Use the same rules before registering an app."""

    def parse(name):
        return parse_record(body.get(name), name)

    fields = compare(source(parse("reference")), record(parse("output")))
    return Response(
        {"fields": fields, "state": "match" if matches(fields) else "hold"},
        headers={"Cache-Control": "no-store"},
    )


def compare(reference, candidate):
    """Check every named field, including fields introduced by the model."""
    result = {}
    for name in sorted(reference.keys() | candidate.keys()):
        if name not in candidate:
            result[name] = "missing"
        elif name not in reference:
            result[name] = "extra"
        elif type(reference[name]) is not type(candidate[name]):
            result[name] = "type"
        elif canonical(reference[name]) != canonical(candidate[name]):
            result[name] = "changed"
        else:
            result[name] = "match"
    return result


def matches(fields):
    return bool(fields) and all(v == "match" for v in fields.values())


def status(row):
    state = "match" if matches(row.fields) else "hold"
    if row.observed is not None:
        state = "reported_match" if matches(row.observed) else "reported_mismatch"
    return state


def present(row):
    return {
        "id": row.pk,
        "application": row.grant.application_id,
        "client": row.grant_id,
        "request_id": row.request_id,
        "trace": row.trace_id,
        "state": status(row),
        "fields": row.fields,
        "observed": row.observed,
        "created": row.created,
        "reported": row.reported,
    }


def fingerprint(grant, key, stage, value):
    # Bind replay to this credential and request. Do not persist individual value hashes.
    return salted_hmac(
        "relay.data-check.v1", canonical([grant.pk, key, stage, value]), algorithm="sha256"
    ).hexdigest()


@transaction.atomic
def submit(grant, body):
    from .telemetry import identifier

    check(
        grant.application_id and grant.application.workspace_id == grant.workspace_id,
        "A check key must belong to one registered application.",
    )
    key = identifier(body.get("request_id"))
    if set(body) == {"request_id"}:
        return present(get_object_or_404(grant.data_checks, request_id=key))
    required = {"request_id", "reference", "output"}
    check(
        required <= set(body) <= required | {"observed", "trace"},
        "Send request_id, reference and output. Include observed only after reading the destination.",
    )
    reference = source(body["reference"])
    output = record(body["output"])
    fields = compare(reference, output)
    trace = body.get("trace")
    if "trace" in body:
        check(type(trace) is int and 0 < trace < 2**63, "Select the ID of a saved app trace.")
        get_object_or_404(
            ExternalTrace,
            pk=trace,
            grant__workspace=grant.workspace,
            grant__application=grant.application_id,
        )
    stamp = fingerprint(grant, key, "check", [reference, output, trace])
    row, changed = DataCheck.objects.select_for_update().get_or_create(
        grant=grant,
        request_id=key,
        defaults={"fields": fields, "fingerprint": stamp, "trace_id": trace},
    )
    if row.fingerprint != stamp:
        raise Stale("The reference, output or trace changed. Choose a new request ID.")
    if "observed" in body:
        check(matches(row.fields), "Resolve the held output before reporting a destination.")
        observed = record(body["observed"])
        evidence = fingerprint(grant, key, "read", observed)
        if row.observed is None:
            row.observed = compare(output, observed)
            row.observation_digest = evidence
            row.reported = timezone.now()
            row.save(update_fields=["observed", "observation_digest", "reported"])
            changed = True
        elif row.observation_digest != evidence:
            raise Stale("A different read-back is already recorded. Keep it and start a new check.")
    if changed and row.trace_id:
        TraceChange.objects.create(trace_id=row.trace_id)
    return present(row)


def link_latest(ws, items):
    """Join one check per visible trace. Load the full verdict on explicit selection."""
    rows = {x["id"]: x for x in items}
    latest = (
        DataCheck.objects.filter(
            grant__workspace=ws,
            trace_id__in=rows,
            grant__application_id=F("trace__grant__application_id"),
        )
        .values("trace_id")
        .annotate(last=Max("pk"))
        .values("last")
    )
    for row in DataCheck.objects.filter(pk__in=latest).only("fields", "observed", "trace_id"):
        rows[row.trace_id]["check"] = {"state": status(row), "id": row.pk}
    return items


@api_view(["GET"])
@permission_classes([AllowAny])
def history(request):
    ws, _ = owner(request)
    rows = DataCheck.objects.select_related("grant").filter(
        grant__workspace=ws, grant__application__workspace=ws
    )
    app = request.query_params.get("application")
    if app is not None:
        check(app.isascii() and app.isdigit() and len(app) <= 19, "Select an application.")
        rows = rows.filter(grant__application=find(ws, int(app)))
    result = {"items": [present(r) for r in rows.order_by("-pk")[:50]]}
    focus = request.query_params.get("focus")
    if focus is not None:
        check(
            focus.isascii() and focus.isdigit() and len(focus) <= 19 and 0 < int(focus) < 2**63,
            "Select a check.",
        )
        result["focus"] = present(get_object_or_404(rows, pk=int(focus)))
    response = Response(result)
    response["Cache-Control"] = "private, no-store"
    return response
