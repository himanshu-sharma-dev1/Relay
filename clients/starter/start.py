"""Run a trace, invoke a published text agent, or read an existing receipt."""

import argparse
import json
import os
import re
import sys
from pathlib import Path
from uuid import uuid4

from relay_sdk import Client, RelayError

CONFIG = json.loads(Path(__file__).with_name("relay.json").read_text())


def connect(kind):
    variable = {
        "check": "RELAY_CHECK_KEY",
        "ingest": "RELAY_TRACE_KEY",
        "invoke": "RELAY_CLIENT_KEY",
    }[kind]
    key = os.getenv(variable)
    if not key:
        raise SystemExit(f"Set {variable} in the server environment.")
    client = Client(key, port=CONFIG["port"])
    details = client.status()
    if details["kind"] != kind or details["application"] != CONFIG["application"]:
        raise SystemExit(f"Choose a {kind} key from the selected application.")
    if details.get("target"):
        raise SystemExit(
            "Use the original app to read or update a reviewed return. This sample needs a text agent key."
        )
    return client


def report(data):
    print(json.dumps(data), flush=True)


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "mode", choices=["trace", "invoke", "receipt", "check"], default="trace", nargs="?"
    )
    parser.add_argument("request_id", nargs="?")
    args = parser.parse_args()
    key = args.request_id or "sample-" + uuid4().hex
    if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,96}", key) or (
        args.mode == "receipt" and not args.request_id
    ):
        raise SystemExit("Supply a stable, non-sensitive request ID.")
    base = f"http://127.0.0.1:{CONFIG['port']}/?view="
    if args.mode == "check":
        client = connect("check")
        # Replace these records with trusted fields and the result of your own app.
        result = client.check({"seat": "12A"}, {"seat": "4C"}, request_id=key)
        report(result)
        report({"history": base + "developer&focus=checks-" + str(CONFIG["application"])})
        return
    if args.mode == "receipt":
        result = connect("invoke").receipt(key)
        report({"run": result["run_id"], "passed": result["passed"], "receipt_read": True})
        return
    monitor = connect("ingest")
    client = None
    if args.mode == "invoke":
        if sys.stdin.isatty():
            raise SystemExit("Review the input file first. Then redirect it into this command.")
        raw = sys.stdin.read(6002)
        text = raw.strip()
        if not text or len(raw.removesuffix("\n")) > 6000 or "\x00" in text:
            raise SystemExit("Supply an approved text input of up to 6000 characters.")
        client = connect("invoke")
    report({"request_id": key, "practice": CONFIG["practice"]})
    context = {"correlation_id": key, "session_id": "starter-python"}
    result = None
    with monitor.trace("Python · app request", **context) as trace:
        with trace.span("Handle request", "chain"):
            if client is None:
                # Replace this sample with your application code. Span names stay static.
                with trace.span("Read line items", "tool"):
                    items = [(2, 9500), (1, 2500)]
                with trace.span("Calculate subtotal", "step"):
                    subtotal = sum(qty * cost for qty, cost in items)
                with trace.span("Check total", "check"):
                    if subtotal + 1000 != 22500:
                        raise RuntimeError("Unexpected amount.")
            else:
                with trace.span("Invoke agent", "http"):
                    result = client.invoke(text, request_id=key, **context)
                    trace.link(result)
                with trace.span("Check Relay receipt", "check"):
                    if client.receipt(key) != result:
                        raise RuntimeError("Response and stored receipt differ.")
    if result:
        report(
            {
                "run": result["run_id"],
                "passed": result["passed"],
                "receipt_read": True,
                "request": base + "developer&focus=invocation-" + str(result["invocation"]),
            }
        )
    if not trace.receipt:
        raise SystemExit("Trace export failed. Check the request ID before retrying.")
    report(
        {
            "trace": base + "traces&focus=live-" + str(trace.receipt["id"]),
            "spans": trace.receipt["spans"],
        }
    )


if __name__ == "__main__":
    try:
        run()
    except RelayError as error:
        raise SystemExit(
            f"Relay request failed ({error.status or 'connection'}). Check the key and port. Read the receipt before retrying an invocation."
        ) from None
