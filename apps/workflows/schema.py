"""Compile a small, acyclic, explicitly connected graph. No expression evaluation."""

import re
from graphlib import CycleError, TopologicalSorter

from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from apps.projects import registry
from apps.projects.pipelines import pk
from apps.projects.sources import check
from apps.verification.errors import Stale

TRIGGERS = ("manual", "fielddesk", "incident", "webhook", "schedule")
BRANCHES = ("condition", "review", "evaluate")
MODELS = ("agent", "gemini", "pipeline")
READS = ("retrieve", "orders", "mcp_orders", "database", "http", "parallel", "batch")
KINDS = (*TRIGGERS, *BRANCHES, *MODELS, *READS, "map", "wait", "n8n", "receipt", "finish")
OUTPUTS = {
    **{k: ("text", "reference", "priority", "event") for k in TRIGGERS},
    "map": ("value",),
    "condition": ("matched",),
    "review": ("approved",),
    "evaluate": ("passed",),
    **{k: ("passed", "answer", "team", "category", "invoice") for k in MODELS},
    **{k: ("status", "count") for k in READS},
    "orders": ("status", "count", "state"),
    "mcp_orders": ("status", "count", "state"),
    "http": ("status",),
    "n8n": ("transport",),
    "receipt": ("status",),
}
CONFIG = {
    "condition": ("path", "operator", "value"),
    "map": ("path", "prefix", "suffix"),
    "review": ("note",),
    "evaluate": ("from_step",),
    "agent": ("path", "revision"),
    "gemini": ("path", "project", "judge"),
    "pipeline": ("path", "pipeline"),
    "retrieve": ("path",),
    "orders": ("path",),
    "mcp_orders": ("path",),
    "database": ("table",),
    "batch": ("references",),
    "parallel": ("references",),
    "schedule": ("minutes",),
    "wait": ("seconds",),
    "n8n": ("scenario",),
    "finish": ("outcome",),
}


def short(x, n=180, required=True):
    return (
        isinstance(x, str)
        and len(x) <= n
        and ("\x00" not in x)
        and (not required or bool(x.strip()))
    )


def validate_refs(paths, prior, graph):
    for value in paths:
        check(short(value, 80) and value.count(".") == 1, "Map a field such as source.text.")
        key, field = value.split(".")
        check(
            key in prior and field in OUTPUTS.get(graph[key]["kind"], ()),
            f"Unavailable upstream output {value}.",
        )


def parameters(ws, node, prior, graph):
    kind, c = node["kind"], node["config"]
    fields = CONFIG.get(kind, ())
    check(isinstance(c, dict) and set(c) <= set(fields), f"Unexpected {kind} settings.")
    if "path" in fields:
        validate_refs([c.get("path")], prior, graph)
    if kind == "condition":
        check(
            c.get("operator") in ("is", "is_not", "contains", "greater", "exists")
            and short(c.get("value", ""), 160, False),
            "Choose a comparison and value.",
        )
        if c["operator"] == "greater":
            check(
                re.fullmatch(r"-?[0-9]{1,12}(\.[0-9]{1,6})?", c.get("value", "")),
                "Compare with a number.",
            )
    elif kind == "map":
        check(
            all(short(c.get(k, ""), 240, False) for k in ("prefix", "suffix")),
            "Mapping text is too long.",
        )
    elif kind == "review":
        check(short(c.get("note"), 280), "Explain the proposed change.")
        check(
            graph[node["otherwise"]]["kind"] == "finish"
            and graph[node["otherwise"]]["config"].get("outcome") == "held",
            "Rejected proposals must end held.",
        )
    elif kind == "evaluate":
        key = c.get("from_step")
        check(
            isinstance(key, str) and key in prior and graph[key]["kind"] in MODELS,
            "Select an earlier model step on this path.",
        )
    elif kind in ("batch", "parallel"):
        refs = c.get("references")
        check(
            isinstance(refs, list)
            and 1 <= len(refs) <= 6
            and all(isinstance(v, str) and re.fullmatch(r"PKG-[0-9]{3}", v) for v in refs),
            "Use up to six synthetic parcel references.",
        )
    elif kind == "database":
        check(c.get("table") in ("runs", "builds", "queue"), "Select an approved table.")
    elif kind == "agent":
        rev = registry.get_revision(ws, c.get("revision"))
        check(rev.agent.project != "devops", "Select a text agent.")
    elif kind == "pipeline":
        get_object_or_404(ws.agent_pipelines, pk=pk(c.get("pipeline")))
    elif kind == "gemini":
        check(
            c.get("project") in ("support", "invoice") and type(c.get("judge", False)) is bool,
            "Select an extraction or support task.",
        )
    elif kind == "wait":
        check(
            type(c.get("seconds")) is int and 1 <= c["seconds"] <= 86400,
            "Wait between one second and a day.",
        )
    elif kind == "schedule":
        check(
            type(c.get("minutes")) is int and 1 <= c["minutes"] <= 10080,
            "Schedule between one minute and a week.",
        )
    elif kind == "n8n":
        check(
            c.get("scenario") in ("success", "unassigned", "dropped"), "Choose a sandbox scenario."
        )
    elif kind == "finish":
        check(c.get("outcome") in ("done", "held"), "Choose a terminal outcome.")


def compile_graph(ws, nodes):
    check(isinstance(nodes, list) and 2 <= len(nodes) <= 24, "Use 2 to 24 connected nodes.")
    graph = {}
    for raw in nodes:
        check(
            isinstance(raw, dict)
            and set(raw) <= {"key", "kind", "title", "config", "next", "otherwise"},
            "Unsupported node property.",
        )
        key = raw.get("key")
        check(
            isinstance(key, str)
            and re.fullmatch(r"[a-z][a-z_0-9]{0,31}", key)
            and key not in graph,
            "Use a unique lower-case step identifier.",
        )
        check(
            raw.get("kind") in KINDS
            and short(raw.get("title", ""), 56, False)
            and isinstance(raw.get("config"), dict),
            "Unsupported node, missing settings or long label.",
        )
        graph[key] = {"title": "", "next": "", "otherwise": "", **raw}
    entry = nodes[0]["key"]
    check(graph[entry]["kind"] in TRIGGERS, "Start with a trigger.")
    parents = {k: set() for k in graph}
    for key, row in graph.items():
        kind = row["kind"]
        check((kind in TRIGGERS) == (key == entry), "Use exactly one trigger.")
        for field, needed in (("next", kind != "finish"), ("otherwise", kind in BRANCHES)):
            target = row[field]
            check(
                isinstance(target, str) and (target in graph if needed else target == ""),
                f"Check the {field} exit of {key}.",
            )
            if target:
                parents[target].add(key)
        if kind in BRANCHES:
            check(row["next"] != row["otherwise"], f"Choose separate exits for {key}.")
    try:
        order = list(TopologicalSorter(parents).static_order())
    except CycleError:
        raise ValidationError({"detail": "Remove cycles. A wait resumes forward."}) from None
    valid = {}
    check(
        sum(n["kind"] == "n8n" for n in graph.values()) <= 1,
        "Limit this version to one n8n handoff.",
    )
    for key in order:
        row = graph[key]
        incoming = [graph[p] for p in parents[key]]
        check(incoming or key == entry, f"Connect the unreachable step {key}.")
        prior = set.intersection(*(valid[p] for p in parents[key])) if incoming else set()
        parameters(ws, row, prior, graph)
        valid[key] = prior | {key}
        if row["kind"] == "n8n":
            check(
                len(incoming) == 1
                and incoming[0]["kind"] == "review"
                and incoming[0]["next"] == key
                and graph[row["next"]]["kind"] == "receipt",
                "Put an approval immediately before n8n and verify immediately after.",
            )
        if row["kind"] == "receipt":
            check(
                len(incoming) == 1
                and incoming[0]["kind"] == "n8n"
                and graph[row["next"]]["kind"] == "finish"
                and graph[row["next"]]["config"].get("outcome") == "done",
                "Only verification can finish the n8n handoff.",
            )
    return list(graph.values())


@transaction.atomic
def save(ws, body):
    name = body.get("name")
    check(short(name, 80), "Give the workflow a name of up to 80 characters.")
    nodes = compile_graph(ws, body.get("nodes"))
    if body.get("workflow"):
        flow = get_object_or_404(ws.workflows.select_for_update(), pk=pk(body["workflow"]))
        if body.get("head") != flow.head:
            raise Stale("Another version was saved. Review it before changing this workflow.")
    else:
        flow = ws.workflows.create(name=name.strip())
    flow.head += 1
    flow.name = name.strip()
    flow.save()
    return flow.editions.create(nodes=nodes, name=flow.name, version=flow.head)
