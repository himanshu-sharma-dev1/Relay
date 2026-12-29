"""Schema-checked read tools and a small audit record without arguments or responses."""

import json
from time import monotonic

from django.views.decorators.csrf import csrf_protect
from jsonschema import Draft202012Validator
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.builds.models import Build
from apps.builds.services import visible
from examples.fielddesk.orders import lookup

from . import mcp_reads, sources
from .access import owner
from .knowledge import retrieve
from .sources import check


def contract(label, fields, required=()):
    return {
        "title": label,
        "input": {
            "type": "object",
            "properties": fields,
            "required": list(required),
            "additionalProperties": False,
        },
        "revision": 1,
        "risk": "Read only",
        "role": "manager",
        "max_bytes": 24000,
        "timeout_ms": 12000,
    }


REFERENCE = {"reference": {"type": "string", "pattern": r"^PKG-[0-9]{3}$", "default": "PKG-104"}}
REGISTRY = {
    "knowledge": contract(
        "Search knowledge",
        {
            "query": {
                "type": "string",
                "minLength": 1,
                "maxLength": 6000,
                "default": "damaged shipment",
            },
            "documents": {
                "type": "array",
                "items": {"type": "integer", "minimum": 1},
                "maxItems": 20,
                "uniqueItems": True,
            },
        },
        ["query"],
    ),
    "builds": contract(
        "GitHub build evidence",
        {
            "build": {"type": "integer", "minimum": 1},
            "job": {"type": "integer", "minimum": 1, "maximum": 200},
        },
    ),
    "queue": contract(
        "Fielddesk queue",
        {
            "task": {"type": "string", "enum": ["all", "support", "invoice"], "default": "all"},
            "state": {"type": "string", "enum": ["all", "open", "returned"], "default": "open"},
        },
    ),
    "orders": contract("Order status · synthetic", REFERENCE, ["reference"]),
    "mcp_orders": contract("Parcel sandbox · MCP", REFERENCE, ["reference"]),
}

ORDER = {
    "type": "object",
    "required": ["reference", "state", "as_of", "eta", "synthetic"],
    "properties": {
        **REFERENCE,
        "state": {"type": "string", "maxLength": 64},
        "synthetic": {"const": True},
        "as_of": {"type": "string", "maxLength": 32},
        "eta": {"type": ["string", "null"], "maxLength": 32},
    },
    "additionalProperties": False,
}
OUTPUTS = {
    "orders": ORDER,
    "mcp_orders": ORDER,
    "knowledge": {
        "type": "array",
        "items": {"type": "object", "required": ["ref", "title", "text"]},
    },
    "builds": {
        "type": "array",
        "items": {"type": "object", "required": ["build", "repo", "number", "attempt", "jobs"]},
    },
    "queue": {
        "type": "array",
        "items": {"type": "object", "required": ["id", "project", "reviewed"]},
    },
}


def read(ws, tool, args):
    if tool == "knowledge":
        return retrieve(ws, args["query"], args.get("documents") or None)
    if tool == "queue":
        return [
            x
            for x in sources.fielddesk_items()
            if args.get("task", "all") in ("all", x["project"])
            and args.get("state", "all") in ("all", "returned" if x["reviewed"] else "open")
        ][:40]
    if tool == "builds":
        jobs = (
            Build.objects.filter(watch__in=visible(ws)).select_related("watch").order_by("-updated")
        )
        if "build" in args:
            jobs = jobs.filter(pk=args["build"])
        return [
            {
                "build": b.pk,
                "watch": b.watch_id,
                "repo": b.watch.repo,
                "number": b.number,
                "attempt": b.attempt,
                "result": b.conclusion or b.state,
                "inspected": bool(b.inspected),
                "jobs": [
                    {
                        "number": i,
                        "conclusion": j.get("conclusion"),
                        "failed_steps": [
                            n
                            for n, s in enumerate(j.get("steps", []), 1)
                            if s.get("conclusion") == "failure"
                        ],
                    }
                    for i, j in enumerate(b.jobs[:32], 1)
                    if args.get("job", i) == i
                ],
            }
            for b in jobs[:8]
        ]
    if tool == "orders":
        return lookup(args["reference"])
    return mcp_reads.call(ws, args["reference"])


def execute(ws, actor, tool, args):
    check(isinstance(tool, str) and tool in REGISTRY, "Choose an approved read tool.")
    spec = REGISTRY[tool]
    check(
        Draft202012Validator(spec["input"]).is_valid(args),
        "Check the required fields and input format.",
    )
    start = monotonic()
    result = None
    try:
        result = read(ws, tool, args)
        status = "ok" if result else "empty"
        if (
            len(json.dumps(result).encode()) > spec["max_bytes"]
            or result
            and not Draft202012Validator(OUTPUTS[tool]).is_valid(result)
            or result
            and tool in ("orders", "mcp_orders")
            and result["reference"] != args["reference"]
        ):
            status, result = "malformed", None
    except mcp_reads.ReadError as exc:
        status = str(exc)
    except (OSError, ValidationError):
        status = "unavailable"
    elapsed = round((monotonic() - start) * 1000, 2)
    if elapsed > spec["timeout_ms"]:
        result, status = None, "timeout"
    event = ws.tool_events.create(actor=actor, tool=tool, status=status, ms=elapsed)
    return {"event": event.pk, "tool": tool, "status": status, "ms": elapsed, "result": result}


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def tools(request):
    ws, actor = owner(request)
    if request.method == "GET":
        consent = ws.tool_approvals.filter(key=mcp_reads.KEY, enabled=True).first()
        return Response(
            {
                "tools": {k: {**spec, "output": OUTPUTS[k]} for k, spec in REGISTRY.items()},
                "approved": consent.approved if consent else None,
                "events": list(
                    ws.tool_events.filter(actor=actor)
                    .order_by("-id")
                    .values("id", "tool", "ms", "status", "created", "usage")[:40]
                ),
            }
        )
    data = request.data
    check(isinstance(data, dict), "Choose an operation.")
    op = data.get("op")
    if op == "read":
        return Response(execute(ws, actor, data.get("tool"), data.get("arguments")))
    if op == "choose":
        from .selection import choose

        return Response(choose(ws, actor, data))
    if op == "disable":
        ws.tool_approvals.filter(key=mcp_reads.KEY).update(enabled=False)
        return Response({"disabled": True})
    check(op in ("discover", "approve"), "Choose a tool operation.")
    try:
        state = mcp_reads.discovery(ws)
    except mcp_reads.ReadError as exc:
        raise ValidationError({"detail": "MCP discovery failed. " + str(exc)}) from None
    if op == "approve":
        check(
            data.get("fingerprint") == state["fingerprint"],
            "The read schema changed. Inspect it again.",
        )
        ws.tool_approvals.update_or_create(
            key=mcp_reads.KEY, defaults={"enabled": True, "actor": actor, "schema": state["schema"]}
        )
        state["approved"] = True
    return Response(state)
