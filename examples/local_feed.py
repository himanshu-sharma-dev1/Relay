"""Example trusted extension that reads a timestamped snapshot from a configured file."""

import json
import os
from datetime import datetime
from pathlib import Path

from apps.connectors.sdk import Connector, ReadRequest, ReadResult

MAX_BYTES = 2_000_000


def read(request: ReadRequest) -> ReadResult:
    path = Path(os.environ["RELAY_FEED_PATH"])
    if not path.is_file():
        raise ValueError
    with path.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError
    page = json.loads(raw)
    if not isinstance(page["jobs"], list) or any(
        not isinstance(job, dict)
        or not isinstance(job.get("enquiry_id"), str)
        or not job["enquiry_id"].strip()
        for job in page["jobs"]
    ):
        raise ValueError
    return ReadResult(
        jobs=[job for job in page["jobs"] if job["enquiry_id"] == request.key],
        complete=page["complete"],
        as_of=datetime.fromisoformat(page["as_of"]),
    )


connector = Connector(name="Local JSON feed", read=read)
