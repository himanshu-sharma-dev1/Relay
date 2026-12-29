"""Export actual local timings with standard OTLP/HTTP, without model calls."""

import argparse
import json
import os
from decimal import Decimal

import requests
from desk import ROOT, SAMPLES
from opentelemetry.exporter.otlp.proto.http import Compression
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor

PORT = int(os.environ.get("RELAY_PORT", "1654"))
if not 1 <= PORT <= 65535:
    raise SystemExit("Choose a valid local Relay port.")
ENDPOINT = f"http://127.0.0.1:{PORT}/api/v1/otlp/v1/traces"


def audit(tracer, verify):
    with tracer.start_as_current_span("Fielddesk invoice audit") as root:
        with tracer.start_as_current_span("Read training invoice"):
            lines = dict(row.split() for row in SAMPLES[2][1].splitlines())
        with tracer.start_as_current_span("Check printed amounts"):
            values = {
                key.lower(): int(Decimal(lines[key]) * 100) for key in ("Subtotal", "Tax", "Total")
            }
            if values["subtotal"] + values["tax"] != values["total"]:
                raise ValueError("Invoice does not balance.")
        if verify:
            with tracer.start_as_current_span("Verify Fielddesk receipt"):
                receipt = json.loads((ROOT / "sample-3.result").read_text())
                expected = {"invoice": lines["Invoice"], "currency": lines["Currency"], **values}
                if receipt.get("output") != expected or receipt.get("project") != "invoice":
                    raise ValueError("Reviewed result differs from the training invoice.")
        return format(root.get_span_context().trace_id, "032x")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--verify-return",
        action="store_true",
        help="Also compare the reviewed sample-3 result with the printed values.",
    )
    args = parser.parse_args()
    session = requests.Session()
    session.trust_env = False
    exporter = OTLPSpanExporter(
        endpoint=ENDPOINT,
        headers={"Authorization": "Bearer " + os.environ["RELAY_TRACE_KEY"]},
        compression=Compression.NoCompression,
        session=session,
        timeout=5,
    )
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    try:
        trace = audit(provider.get_tracer("fielddesk"), args.verify_return)
        print("Invoice checked. Look up this trace in Developer hub to confirm delivery.")
        print(trace)
    finally:
        provider.shutdown()


if __name__ == "__main__":
    main()
