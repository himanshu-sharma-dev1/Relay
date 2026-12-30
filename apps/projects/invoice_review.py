"""Offline exercises. Read only the fixed public examples supplied with Relay."""

import json
from pathlib import Path
from statistics import median

from .contracts import verify_output

ROOT = Path(__file__).resolve().parents[2]
FILES = ROOT / "examples" / "invoice_review"
CASES = ROOT / "examples" / "invoice_cases.json"

# Swap the aid between reviewers. Each block has two holds and two reviews.
BLOCKS = (
    ("wrong-id", "cents", "duplicate", "zero"),
    ("fraction", "missing", "mixed-label", "currency"),
)
VERSION = "invoice-review-1"


def decision(source, output):
    if not isinstance(source, str) or not 0 < len(source) <= 6000 or not source.strip():
        raise ValueError("Use a non-empty invoice of at most 6,000 characters.")
    if not isinstance(output, dict):
        raise ValueError("The extraction must be one JSON object.")
    _, checks = verify_output("invoice", {"text": source}, output)
    return {"decision": "review" if all(checks.values()) else "hold", "checks": checks}


def evaluate():
    """Compute verdicts from the answer and source before comparing with independent labels."""
    cases = json.loads(CASES.read_text(encoding="utf-8"))
    if not cases or len(set(c["id"] for c in cases)) != len(cases):
        raise ValueError("Review examples need unique IDs.")
    for case in cases:
        if case["expect"] not in ("hold", "review"):
            raise ValueError("Use a hold or review label.")
        case.update(decision(case["source"], case["output"]))
    return cases


def metrics(cases):
    wrong = [c for c in cases if c["decision"] != c["expect"]]
    return {
        "total": len(cases),
        "matched": len(cases) - len(wrong),
        "false_review": sum(c["expect"] == "hold" for c in wrong),
        "false_hold": sum(c["expect"] == "review" for c in wrong),
    }


def exercise(order):
    if order not in ("A", "B"):
        raise ValueError("Choose order A or B.")
    return [
        {"id": key, "assisted": block == (1 if order == "A" else 0)}
        for block, keys in enumerate(BLOCKS)
        for key in keys
    ]


def aggregate(trials):
    """Recompute results from exported choices. Refuse partial, unknown or mixed trials."""
    labels = {c["id"]: c["expect"] for c in evaluate()}
    groups = {"manual": [], "assisted": []}
    orders = []
    fingerprints = set()
    if not trials:
        raise ValueError("Provide a completed review trial.")
    for trial in trials:
        if (
            not isinstance(trial, dict)
            or trial.keys() != {"version", "order", "choices"}
            or trial["version"] != VERSION
            or not isinstance(trial["choices"], list)
        ):
            raise ValueError("Expected a complete export for this review version.")
        fingerprint = json.dumps(trial, sort_keys=True)
        if fingerprint in fingerprints:
            raise ValueError("The same result was supplied twice.")
        fingerprints.add(fingerprint)
        orders.append(trial["order"])
        path = exercise(trial["order"])
        if len(trial["choices"]) != len(path):
            raise ValueError("The review trial is incomplete.")
        for step, item in zip(path, trial["choices"], strict=True):
            if (
                not isinstance(item, dict)
                or item.keys() != {"id", "decision", "elapsed_ms"}
                or item["id"] != step["id"]
                or item["decision"] not in ("hold", "review")
                or type(item["elapsed_ms"]) is not int
                or not 0 <= item["elapsed_ms"] <= 86400000
            ):
                raise ValueError("Review choices or timings do not match the assigned order.")
            group = "assisted" if step["assisted"] else "manual"
            groups[group].append({**item, "expect": labels[item["id"]]})
    return {
        "exports": len(trials),
        "orders": {order: orders.count(order) for order in ("A", "B")},
        **{
            key: {**metrics(items), "median_ms": median(i["elapsed_ms"] for i in items)}
            for key, items in groups.items()
        },
    }


def render():
    """Return one portable HTML file. Only Python evaluates business rules."""
    cases = evaluate()
    capture = json.loads((ROOT / "docs/demos/evidence/invoice.json").read_text(encoding="utf-8"))
    first = cases[0]
    if first["source"] == capture["source"]["text"] and first["output"] == capture["output"]:
        first["captured"] = {"model": capture["model"], "score": capture["judge"]["score"]}
    data = {
        "version": VERSION,
        "cases": cases,
        "metrics": metrics(cases),
        "orders": {k: exercise(k) for k in ("A", "B")},
    }
    html = (FILES / "index.html").read_text(encoding="utf-8")
    return (
        html.replace("/* REVIEW_CSS */", (FILES / "style.css").read_text(encoding="utf-8"))
        .replace("/* REVIEW_JS */", (FILES / "exercise.js").read_text(encoding="utf-8"))
        .replace("REVIEW_DATA", json.dumps(data).replace("<", r"\u003c"))
    )
