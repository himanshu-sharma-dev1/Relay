"""Send a signed source expectation before invoking the optional n8n workflow."""

import argparse
import hmac
import json
import os
import time
from datetime import datetime, timezone
from urllib.request import Request, urlopen
from uuid import uuid4

parser = argparse.ArgumentParser()
parser.add_argument("--relay", default="http://127.0.0.1:8765")
parser.add_argument("--workflow", help="Local n8n webhook URL")
parser.add_argument(
    "--direct", action="store_true", help="Write directly to the local CRM simulator"
)
args = parser.parse_args()
key = json.loads(os.environ["RELAY_SOURCE_KEYS"])["form"]
data = dict(
    schema_version=1,
    event_id=uuid4().hex,
    enquiry_id="WEB-" + uuid4().hex[:8],
    branch="east",
    attempt="submitted",
    submitted_at=datetime.now(timezone.utc).isoformat(),
)


def send(url, payload, headers):
    req = Request(url, payload, {"Content-Type": "application/json", **headers})
    with urlopen(req, timeout=10) as r:
        print(r.status, r.read(250).decode())


body = json.dumps(data).encode()
stamp = str(int(time.time()))
print(data["enquiry_id"])
send(
    args.relay + "/api/v1/events/form",
    body,
    {
        "X-Relay-Time": stamp,
        "X-Relay-Signature": hmac.new(
            key.encode(), stamp.encode() + b"." + body, "sha256"
        ).hexdigest(),
    },
)
if args.direct or args.workflow:
    send(args.workflow or "http://127.0.0.1:8766/jobs", body, {})
