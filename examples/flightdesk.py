"""A separate booking app that has its own records. No airline, email or model calls."""

import argparse
import json
import os
import sqlite3
import sys
from contextlib import closing
from getpass import getpass
from pathlib import Path
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "clients/python"))

from relay_sdk import Client, RelayError


def run(client, *, drift=False, monitor=None):
    identity = client.status()
    if identity["kind"] != "check" or not identity["application"]:
        raise ValueError("Choose a data check key from Connect an app.")
    key = "flight-" + uuid4().hex[:12]
    with closing(sqlite3.connect(":memory:")) as db:
        db.row_factory = sqlite3.Row
        db.executescript("""
            CREATE TABLE booking (seat TEXT, fare_cents INTEGER, cabin TEXT);
            INSERT INTO booking VALUES ('12A', 17900, 'economy');
            CREATE TABLE outbox (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        """)
        if monitor:
            info = monitor.status()
            if info["kind"] != "ingest" or info["application"] != identity["application"]:
                raise ValueError("Use a trace key for the same application.")
            with monitor.trace("Booking lookup", correlation_id=key) as span:
                with span.span("Read SQLite booking", "tool"):
                    reference = dict(db.execute("SELECT * FROM booking").fetchone())
            if not span.receipt:
                raise RuntimeError("Trace unavailable. No write attempted.")
            trace = span.receipt["id"]
            print("Trace", trace)
        else:
            reference = dict(db.execute("SELECT * FROM booking").fetchone())
            trace = None
        # Substitute a real model result here. The first fixture invents an upgrade.
        bad = {"seat": "4C", "fare_cents": 17900, "upgrade": True}
        held = client.check(reference, bad, request_id=key + "-1", trace=trace)
        rows = db.execute("SELECT COUNT(*) FROM outbox").fetchone()[0]
        if held["state"] != "hold" or rows:
            raise RuntimeError("The conflicting extraction should be held before a write.")
        print("Held before write", held["fields"])
        print("Outbox rows after hold", rows)
        # A separate revision with the complete facts requires its own request ID.
        revised = {"seat": "12A", "fare_cents": 17900, "cabin": "economy"}
        rid = key + "-2"
        ready = client.check(reference, revised, request_id=rid, trace=trace)
        if ready["state"] != "match":
            raise RuntimeError("The corrected record failed the source comparison.")
        with db:
            db.execute("INSERT INTO outbox VALUES (?, ?)", (rid, json.dumps(revised)))
            if drift:
                # Simulate a bad mapping in the receiving app after the source check.
                db.execute(
                    "UPDATE outbox SET payload = ?", (json.dumps({**revised, "seat": "2B"}),)
                )
        saved = json.loads(
            db.execute("SELECT payload FROM outbox WHERE id = ?", (rid,)).fetchone()[0]
        )
        report = client.check(reference, revised, request_id=rid, observed=saved, trace=trace)
        if client.check_result(rid) != report:
            raise RuntimeError("The stored result does not match the caller's result.")
        print("Booking seat", reference["seat"], "· SQLite outbox seat", saved["seat"])
        print("FlightDesk read its own outbox", report["state"], report["observed"])
        print(
            f"Open http://127.0.0.1:{client.port}/?view=developer&focus=checks-{identity['application']}"
        )
        return report["state"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--drift", action="store_true", help="Introduce a seat mismatch in the local outbox."
    )
    parser.add_argument(
        "--trace", action="store_true", help="Link the source query using a separate trace key."
    )
    args = parser.parse_args()
    secret = os.environ.get("RELAY_CHECK_KEY") or getpass("Relay data check key: ")
    if not secret.strip():
        raise SystemExit("Provide a data check key.")
    try:
        monitor = None
        if args.trace:
            trace_key = os.getenv("RELAY_TRACE_KEY") or getpass("Relay trace key: ")
            if not trace_key.strip():
                raise SystemExit("Provide a trace key.")
            monitor = Client(trace_key.strip())
        state = run(Client(secret.strip()), drift=args.drift, monitor=monitor)
        if state != ("reported_mismatch" if args.drift else "reported_match"):
            raise SystemExit("Unexpected destination state.")
    except (RelayError, ValueError, RuntimeError) as exc:
        raise SystemExit(str(exc)) from None


if __name__ == "__main__":
    main()
