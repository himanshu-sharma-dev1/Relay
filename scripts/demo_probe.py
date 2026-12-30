"""Exercise the real project runtime with fixed public inputs and no client writes."""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from examples.connected.fixtures import TICKETS, builds
from scripts import live


def cases():
    return {
        "invoice": {
            "text": "Invoice IV-275\nCurrency USD\nSubtotal 215.00\nTax 10.00\nTotal 275.00"
        },
        "support": {"text": next(text for key, _, text in TICKETS if key == "FD-356")},
        "devops": json.loads(next(text for key, _, text, _ in builds() if key == "demo-86081-1")),
    }


def run(project, data):
    from apps.projects.contracts import PROMPTS
    from apps.projects.runtime import stages

    stream = stages(project, data, PROMPTS[project], True)
    spans = []
    while True:
        try:
            event = next(stream)
        except StopIteration as done:
            model, result = done.value
            break
        if event["state"] == "complete":
            spans.append({k: event.get(k) for k in ("label", "input", "output", "ms", "error")})
    return {
        "project": project,
        "source": data,
        "model": model,
        "output": result.get("output"),
        "judge": result.get("judge"),
        "checks": result.get("checks"),
        "passed": result.get("passed"),
        "trace": spans,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--hosted", action="store_true", help="Spend up to two Gemini calls per example"
    )
    parser.add_argument("--case", choices=cases())
    args = parser.parse_args()
    selected = {k: v for k, v in cases().items() if not args.case or args.case == k}
    if not args.hosted:
        print(json.dumps(selected, indent=2))
        return
    live.configure()
    from django.db import OperationalError

    from apps.investigations.providers import configured
    from apps.projects.observe import budget

    if not configured().key:
        raise SystemExit(
            "Run .venv/bin/python scripts/live.py --open and configure Gemini in Agent lab."
        )
    try:
        remaining = budget()
    except OperationalError:
        raise SystemExit(
            "Cannot read the private database. Run .venv/bin/python scripts/live.py --open "
            "and check the workspace before trying the hosted probe."
        ) from None
    if remaining["limit"] - remaining["used"] < 2 * len(selected):
        raise SystemExit("Insufficient daily allowance for this check.")
    errors = False
    for project, data in selected.items():
        record = run(project, data)
        print(json.dumps(record), flush=True)
        errors |= (
            not record["checks"] or not record["judge"] or any(s["error"] for s in record["trace"])
        )
    if errors:
        raise SystemExit("Incomplete model run. Inspect trace errors before retrying.")


if __name__ == "__main__":
    main()
