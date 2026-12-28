"""A finite graph with explicit exits and no executable configuration."""

import re
from dataclasses import dataclass

from rest_framework.exceptions import ValidationError

from apps.console.selectors import OUTCOMES
from apps.operations.routing import PRIORITIES

ACTIONS = {"assign", "tag", "priority", "escalate", "acknowledge", "snooze", "note", "resume"}
KINDS = ACTIONS | {"start", "finish", "evidence", "condition", "guidance"}
FIELDS = {
    "status": OUTCOMES,
    "attempt": ("success", "timeout", "error", "submitted", "no_trigger", "unreported"),
    "branch": (),
    "priority": PRIORITIES,
    "incident": ("open", "none"),
    "unassigned": ("yes", "no"),
    "overdue": ("yes", "no"),
    "silent": ("yes", "no"),
}
KEY = re.compile(r"[a-zA-Z][a-zA-Z0-9_-]{0,47}")


def check(condition, text):
    if not condition:
        raise ValidationError({"detail": text})


def clean(value, limit):
    return (
        isinstance(value, str)
        and value
        and value == value.strip()
        and len(value) <= limit
        and value.isprintable()
    )


def ident(value):
    check(isinstance(value, str) and KEY.fullmatch(value), "Use a valid node reference.")
    return value


def positive(value):
    if isinstance(value, str) and value.isascii() and value.isdigit() and len(value) <= 19:
        value = int(value)
    check(type(value) is int and 0 < value < 2**63, "Choose a valid record or version.")
    return value


def inspect_node(item):
    check(isinstance(item, dict), "Each node must be an object.")
    key = ident(item.get("id"))
    kind = item.get("kind")
    check(isinstance(kind, str) and kind in KINDS, f"{key} has an unsupported node type.")
    attrs = {"id", "kind", "x", "y"}
    for axis in ("x", "y"):
        n = item.get(axis)
        check(type(n) in (int, float) and -12000 <= n <= 12000, f"Move {key} closer to the canvas.")
    value = item.get("value")
    if kind == "condition":
        attrs.update(["field", "value"])
        field = item.get("field")
        check(isinstance(field, str) and field in FIELDS, f"Select the field on {key}.")
        check(
            clean(value, 80) and (not FIELDS[field] or value in FIELDS[field]),
            f"Select a valid match on {key}.",
        )
    if kind in ("assign", "tag", "priority", "snooze", "note"):
        attrs.add("value")
        limit = {"tag": 32, "assign": 150, "note": 180}.get(kind, 20)
        check(clean(value, limit), f"Enter a value for {kind} up to {limit} characters.")
        if kind == "priority":
            check(value in PRIORITIES, "Choose a known priority.")
        if kind == "snooze":
            check(value in ("15", "60", "240", "1440"), "Choose a supported snooze period.")
    check(set(item) == attrs, f"Unsupported settings on {key}.")
    return key


@dataclass(frozen=True)
class Plan:
    name: str
    graph: dict
    nodes: dict
    links: dict
    start: str


def compile_graph(data):
    name = data.get("name")
    check(clean(name, 70), "Name your flow using up to 70 characters.")
    graph = data.get("graph")
    check(isinstance(graph, dict) and set(graph) == {"nodes", "edges"}, "Choose a Relay graph.")
    raw, edges = graph["nodes"], graph["edges"]
    check(isinstance(raw, list) and 2 <= len(raw) <= 32, "A flow needs 2–32 nodes.")
    check(
        isinstance(edges, list) and 1 <= len(edges) <= 62, "Connect your nodes with up to 62 edges."
    )
    nodes = {inspect_node(item): item for item in raw}
    check(len(nodes) == len(raw), "Each node must have its own reference.")
    starts = [k for k, v in nodes.items() if v["kind"] == "start"]
    check(len(starts) == 1, "Add exactly one start node.")
    links = {k: {} for k in nodes}
    for edge in edges:
        check(
            isinstance(edge, dict) and set(edge) == {"source", "target", "port"},
            "Use a valid connection.",
        )
        src, dst, port = ident(edge["source"]), ident(edge["target"]), edge["port"]
        check(src in nodes and dst in nodes, "Connect existing nodes only.")
        check(
            port in ("next", "yes", "no") and port not in links[src],
            "Each output can have only one destination.",
        )
        links[src][port] = dst
    for k, node in nodes.items():
        required = {"condition": {"yes", "no"}, "finish": set()}.get(node["kind"], {"next"})
        check(
            set(links[k]) == required, f"Check the outputs of {k}. Connect each port exactly once."
        )
    visiting = set()
    done = set()

    def walk(k):
        check(k not in visiting, "The graph contains a loop. Route every branch to a finish.")
        if k in done:
            return
        visiting.add(k)
        for child in links[k].values():
            walk(child)
        visiting.remove(k)
        done.add(k)

    walk(starts[0])
    check(done == nodes.keys(), "Connect all nodes to the start or remove unused nodes.")
    return Plan(name, graph, nodes, links, starts[0])
