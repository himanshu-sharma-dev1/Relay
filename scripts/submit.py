"""Submit the independent expectation first. A callback never proves CRM delivery."""

import argparse
import hmac
import json
import os
import time
from datetime import datetime, timezone
from uuid import uuid4

import httpx


def publish(client, base, key, payload):
    body = json.dumps(payload, separators=(",", ":")).encode()
    stamp = str(int(time.time()))
    signature = hmac.new(key.encode(), stamp.encode() + b"." + body, "sha256").hexdigest()
    result = client.post(
        base.rstrip("/") + "/api/v1/events/form",
        content=body,
        headers={
            "Content-Type": "application/json",
            "X-Relay-Time": stamp,
            "X-Relay-Signature": signature,
        },
    )
    if result.status_code not in (200, 201):
        raise SystemExit(f"Relay rejected this delivery (HTTP {result.status_code}).")
    print("Recorded", payload["attempt"], "as delivery", result.json()["delivery"])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--relay", default="http://127.0.0.1:8765")
    parser.add_argument("--branch", default="east")
    dispatch = parser.add_mutually_exclusive_group()
    dispatch.add_argument("--workflow", help="Authorized test workflow webhook URL")
    dispatch.add_argument("--direct", action="store_true", help="Send to the local CRM simulator")
    args = parser.parse_args()
    key = json.loads(os.environ["RELAY_SOURCE_KEYS"])["form"]
    data = dict(
        schema_version=1,
        event_id=uuid4().hex,
        enquiry_id="WEB-" + uuid4().hex[:12],
        branch=args.branch,
        attempt="submitted",
        submitted_at=datetime.now(timezone.utc).isoformat(),
    )
    print(data["enquiry_id"])
    with httpx.Client(timeout=10, follow_redirects=False, trust_env=False) as client:
        publish(client, args.relay, key, data)
        if not args.workflow and not args.direct:
            return
        try:
            response = client.post(args.workflow or "http://127.0.0.1:8766/jobs", json=data)
            attempt = "success" if response.is_success else "error"
        except httpx.TimeoutException:
            attempt = "timeout"
        except httpx.HTTPError:
            attempt = "error"
        publish(client, args.relay, key, {**data, "event_id": uuid4().hex, "attempt": attempt})
        if attempt != "success":
            raise SystemExit("Check the independent CRM read before trying again.")


if __name__ == "__main__":
    main()
