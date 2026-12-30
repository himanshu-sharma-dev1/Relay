"""Check one product listing or model card. Uses recorded data unless you pass --live."""

import argparse
import json
import os
import sys
from getpass import getpass
from pathlib import Path
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "clients/python"))

from relay_sdk import Client, RelayError

from apps.connectors import catalog_sources as catalog


def client_for(env, label):
    secret = (os.getenv(env) or getpass(label + " key: ")).strip()
    if not secret:
        raise ValueError("Supply a " + label + " key.")
    return Client(secret)


def unique(pairs):
    record = dict(pairs)
    if len(record) != len(pairs):
        raise ValueError("Repeated JSON field in draft.")
    return record


def run(args):
    client = client_for("RELAY_CHECK_KEY", "data check")
    identity = client.status()
    app = identity["application"]
    if identity["kind"] != "check" or not app:
        raise ValueError("Choose a data check key for an application.")
    provided = None
    if args.draft:
        if args.draft.stat().st_size > 32000:
            raise ValueError("Supply a JSON object of at most 32 KB.")
        provided = json.loads(args.draft.read_text(encoding="utf-8"), object_pairs_hook=unique)
        if not isinstance(provided, dict):
            raise ValueError("Supply one JSON object as the draft.")
    options = {k: v for k, v in vars(args).items() if v is not None}
    service = args.service
    name = "Shopify" if service == "shopify" else "Hugging Face"
    key = service + "-" + uuid4().hex[:12]

    def read():
        return catalog.fetch(service, options) if args.live else catalog.sample(service)

    trace = None
    if args.trace:
        monitor = client_for("RELAY_TRACE_KEY", "trace")
        meta = monitor.status()
        if meta["kind"] != "ingest" or meta["application"] != app:
            raise ValueError("Use a trace key from the same app.")
        with monitor.trace(name + " listing", correlation_id=key) as span:
            with span.span(
                "Read public record" if args.live else "Read recorded example",
                "http" if args.live else "tool",
            ):
                item = read()
        if not span.receipt:
            raise RuntimeError("No trace receipt. No listing submitted.")
        trace = span.receipt["id"]
        print("Trace", trace)
    else:
        item = read()
    print(name, item["mode"], item["read_at"], "· read only")
    reference = item["reference"]
    # Supply --draft to gate a real output. Without it we demonstrate two separate revisions.
    drafts = [provided] if provided is not None else [catalog.conflict(item), reference]
    for index, draft in enumerate(drafts, 1):
        rid = f"{key}-{index}"
        report = client.check(reference, draft, request_id=rid, trace=trace)
        if report != client.check_result(rid):
            raise RuntimeError("The stored check does not match the response.")
        print("Check", report["id"], report["state"], report["fields"])
        if provided is None and report["state"] != ("hold" if index == 1 else "match"):
            raise RuntimeError("Unexpected example outcome.")
    focus = f"checks-{app}-{report['id']}"
    print(f"Open http://127.0.0.1:{client.port}/?view=developer&focus={focus}")
    return 2 if report["state"] == "hold" else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("service", choices=catalog.SERVICES)
    parser.add_argument("--live", action="store_true", help="Read the public API once.")
    parser.add_argument("--trace", action="store_true", help="Link a trace using a separate key.")
    parser.add_argument(
        "--draft", type=Path, help="Check one local JSON file. A hold exits with code 2."
    )
    parser.add_argument("--store", help="mock.shop or the shop name without a domain.")
    parser.add_argument("--product", help="Shopify product handle.")
    parser.add_argument("--variant", type=int, help="Variant ordinal, starting at 1.")
    parser.add_argument("--repo", help="Public Hub ID, e.g. google-bert/bert-base-uncased.")
    args = parser.parse_args()
    shop = any(item is not None for item in (args.store, args.product, args.variant))
    if (args.repo is not None or shop) and not args.live:
        parser.error("Use --live for custom source identifiers.")
    if (args.service == "shopify" and args.repo is not None) or (
        args.service == "huggingface" and shop
    ):
        parser.error("Choose identifiers for the selected service.")
    try:
        return run(args)
    except (RelayError, OSError, ValueError, RuntimeError, RecursionError) as exc:
        raise SystemExit(str(exc)) from None


if __name__ == "__main__":
    sys.exit(main())
