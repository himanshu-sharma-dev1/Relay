"""Recheck public captures with the same field checks as generation, entirely offline."""

import json
from pathlib import Path

from .contracts import prepare, verify_output

CAPTURES = Path(__file__).resolve().parents[2] / "docs" / "demos" / "evidence"
LESSONS = ("invoice", "support", "devops", "connect")


def recordings(lesson):
    # Only fixed filenames are read. No user history, client database or credential access.
    def read(name):
        return json.loads((CAPTURES / name).read_text(encoding="utf-8"))

    if lesson == "connect":
        python, cli = read("parcel.json")
        return [("Python SDK", python), ("n8n CLI", cli), ("n8n editor", read("n8n-editor.json"))]
    if lesson not in LESSONS:
        raise ValueError("Unknown lesson")
    initial = (CAPTURES / "initial.jsonl").read_text(encoding="utf-8").splitlines()
    (first,) = [item for item in map(json.loads, initial) if item["project"] == lesson]
    items = [("First run", first)]
    if lesson == "invoice":
        items.append(("Retry", read("invoice.json")))
    if lesson == "devops":
        items.extend([("Retry 1", read("devops.json")), ("Retry 2", read("retry.json"))])
    return items


def evaluate(name, record):
    project = record["project"]
    source = record["source"]
    context = prepare(project, source)
    output, checks = verify_output(project, context, record["output"])
    passed = all(checks.values())
    return {
        "name": name,
        "model": record["model"],
        "source": source,
        "output": output,
        "checks": checks,
        "passed": passed,
        "matches_recording": checks == record["checks"] and passed == record["passed"],
        "judge": record["judge"],
        "trace": record.get("trace", []),
        "reads": record.get("reads"),
        "replays": record.get("replays"),
    }


def replay(lesson):
    return [evaluate(name, record) for name, record in recordings(lesson)]
