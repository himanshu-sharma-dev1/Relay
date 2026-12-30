"""Connect a new application to a published support agent and check request identity."""

import json
from uuid import uuid4

from relay_sdk import Client, RelayError


def main():
    client = Client()
    request = "parcel-" + uuid4().hex[:12]

    def ask():
        return client.invoke(
            "My parcel arrived damaged. How do I report it?",
            request_id=request,
            session_id="parcel-desk",
            correlation_id=request,
        )

    first = ask()
    receipt = client.receipt(request)
    replay = ask()
    if not first == receipt == replay:
        raise SystemExit("Responses differ. Inspect Client requests before retrying.")
    print(
        json.dumps(
            {
                "request_id": request,
                **{key: first.get(key) for key in ("model", "output", "checks", "judge", "passed")},
            }
        )
    )
    if not first.get("passed") or not first.get("judge"):
        raise SystemExit("Review the checks and judge availability in Relay.")


if __name__ == "__main__":
    try:
        main()
    except RelayError as exc:
        raise SystemExit(str(exc)) from None
