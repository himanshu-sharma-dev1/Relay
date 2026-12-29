"""Run a real, review-only Fielddesk request through a published Relay agent."""

import argparse
import json
import os
from uuid import uuid4

from relay_sdk import Client, observe


@observe("Normalize question", kind="tool")
def clean(text):
    return " ".join(text.split())


def run(agent, monitor, text, request_id):
    app = agent.status().get("application")
    tags = (
        {"session_id": "fielddesk-python", "correlation_id": request_id}
        if app and monitor.status().get("application") == app
        else {}
    )
    with monitor.trace("Fielddesk triage", **tags) as trace:
        with trace.span("Triage", "chain"):
            question = clean(text)
            with trace.span("Invoke published agent", "http"):
                result = agent.invoke(question, request_id=request_id, **tags)
                trace.link(result)
            with trace.span("Verify saved receipt", "check"):
                receipt = agent.receipt(request_id)
                if result != receipt:
                    raise RuntimeError("Read-back did not match the response.")
    return {
        "run": result["run_id"],
        "response": result["output"],
        "passed": result["passed"],
        "receipt_verified": True,
        "trace": trace.receipt["trace_id"] if trace.receipt else None,
        "trace_error": trace.error,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("question")
    parser.add_argument("--request-id", default=uuid4().hex)
    args = parser.parse_args()
    print(json.dumps({"request_id": args.request_id}), flush=True)
    result = run(Client(), Client(os.environ["RELAY_TRACE_KEY"]), args.question, args.request_id)
    print(json.dumps(result, indent=2))
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
