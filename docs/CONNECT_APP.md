# Connect an existing app

A booking says **12A**. A draft says **4C** and invents a free upgrade. One successful API call can still deliver bad data. Compare the two records first, then inspect a separate read from your destination.

[Try a temporary workspace](../README.md#try-it-in-one-command) · [Read the SDK guide](DEVELOPER.md) · [Run the booking app](../examples/flightdesk.py) · [Inspect the rules](../apps/gateway/data_checks.py)

[Watch FlightDesk](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-FlightDesk.mp4) · [Read a Shopify product or Hugging Face record](CATALOG_CHECKS.md)

## Start with the answer you already have

1. From the extracted source folder run `bash "Relay Examples.command" --rehearse`. Keep that terminal open. The paired browser uses port 11655. A saved Practice workspace uses 1655 and the private workspace uses 1654.
2. Choose **AI workspace → Connect an app → Data checks**. Select **Compare fields**. The example holds the answer because the cabin is missing, the seat changed and the upgrade is unexpected. The fare matches.
3. Correct the output, compare again and look for **Source matches**. Paste your own two JSON objects to try it. Preview sends them to your local server and saves nothing. It needs no account with an AI provider and makes no inference calls.

For the trusted reference, use the relevant fields in your source system, such as an order or an approved price list. A second copy of the model's answer cannot serve as independent evidence. Exact comparisons will also flag harmless changes to text formatting. Choose the fields that must agree and normalize them in your app first.

## Connect your code

Choose a service name and environment. Select **Register & create check key**. Copy it once into the backend that runs on this machine. Try **Send test check**. Choose **Done with key** and verify that you can still open the result. Use **Clients** to revoke a key. Each permission gets its own credential.

| You need to | Choose | Where the evidence appears |
| --- | --- | --- |
| Compare structured output with your source | **Data checks** | Recent data checks, plus an optional link to a trace |
| Follow an existing app's tools, timings and model usage | **Send traces** | Trace explorer → Live apps |
| Ask a published Relay agent to do work | **Call an agent** | Client requests, the run and its receipt |

**Python and Node.js** — The screen contains runnable examples and downloadable kits for the selected profile. Extract a kit, set `RELAY_CHECK_KEY` in the process environment and run `python3 start.py check` or `node start.mjs check`. Each sends one fictional seat conflict. Replace its two objects with your own data. The download includes the client and no secrets. See the [Python](../clients/python/relay_sdk/client.py) and [Node.js](../clients/node/index.mjs) implementations.

**Any backend with HTTP** — Choose **cURL** to copy a request for your current port. Use `POST /api/v1/sdk/check`, JSON content and an `Authorization` header with `Bearer <check key>`. For example, these are two different versions of one booking.

```json
{
  "request_id": "booking-82-v1",
  "reference": {"seat": "12A", "fare_cents": 17900, "cabin": "economy"},
  "output": {"seat": "4C", "fare_cents": 17900, "upgrade": "free"}
}
```

Relay returns HTTP 200 when it has evaluated this request. **Read `state` before your application takes action.** A hold is a completed comparison that failed. Relay cannot prevent a write by an application that ignores this signal.

```json
{
  "request_id": "booking-82-v2",
  "reference": {"seat": "12A", "fare_cents": 17900, "cabin": "economy"},
  "output": {"seat": "12A", "fare_cents": 17900, "cabin": "economy"}
}
```

When this returns `match`, apply your own authorization and deduplication rules. If the write is permitted and succeeds, read the destination. Send the same second request with an extra `observed` object containing the fields actually read. Example client code that inspects the result of a previous write follows.

```python
import os
from relay_sdk import Client

checks = Client(os.environ["RELAY_CHECK_KEY"], port=11655)
source = {"seat": "12A", "fare_cents": 17900, "cabin": "economy"}
draft = {"seat": "12A", "fare_cents": 17900, "cabin": "economy"}
saved = {"seat": "2B", "fare_cents": 17900, "cabin": "economy"}
decision = checks.check(source, draft, request_id="booking-82-v2", observed=saved)
print(decision["state"], decision["observed"]["seat"])
```

Run the snippet in the extracted Python kit. It uses example objects and prints `reported_mismatch changed`. The equivalent Node call is `await checks.check(source, draft, "booking-82-v2", { observed: saved })`. A replay with the same key and inputs returns the saved verdict. A changed draft, reference, trace or conflicting observation needs a new ID. To retrieve a known decision without re-sending values, post only `{"request_id":"booking-82-v2"}` using the same key.

| State | What the caller knows |
| --- | --- |
| `hold` | A field changed, is missing or unexpected, or has a different JSON type. Stop and review. |
| `match` | Supplied fields agree. There is no destination evidence. |
| `reported_match` | The caller says the destination agrees with the checked output. |
| `reported_mismatch` | At least one field in the caller's destination read differs. Investigate before retrying. |

A timeout, HTTP error or invalid response leaves the result uncertain. Recover the stored decision and inspect your own destination before repeating any side effect.

## See both outcomes in a fourth app

From the source root run these in a second terminal. Each command prompts for your check key if the environment variable is absent. Set `RELAY_PORT` to the profile you used.

```sh
RELAY_PORT=11655 python3 examples/flightdesk.py
RELAY_PORT=11655 python3 examples/flightdesk.py --drift
```

FlightDesk creates its own in-memory SQLite booking and outbox, proposes an incorrect draft and stops before a write. It then checks a corrected version and writes it. The second command changes the seat in the outbox after writing. FlightDesk reads the actual row back and reports the mismatch. Each command uses fresh IDs and discards its own temporary database. The draft is scripted. The HTTP requests, database reads, write and comparisons are real.

For a trace, select **Send traces** on the same registered app. Create a separate trace key. Run `RELAY_PORT=11655 python3 examples/flightdesk.py --drift --trace` and provide both keys at the hidden prompts. Open **Recent data checks → Open trace**. Inspect the timed SQLite lookup and return through **Open check**. The trace links to its latest check. Both drafts keep their own verdict. This also works in your code by passing the numerical trace receipt ID as `trace`.

![An app reports that a seat changed after a successful source comparison](demos/flightdesk.png)

## Connect local n8n

Choose **n8n** in the code panel and download the inactive workflow. Import into an n8n instance running directly on the same machine. On the HTTP Request node, select Header Auth and add `Authorization` with value `Bearer <check key>` in n8n's credential store. Execute manually. The supplied booking produces `hold`. The export has no keys, no automatic trigger and no write action.

For an existing workflow, map your trusted record, output and stable request ID into the HTTP node. Follow it with an IF node that routes only `state == match` to your normal review process. Route failures and unknowns to a person. Choose **Send traces → n8n** for a separate trace example. See [workflow intake and invocation](PHASE_5_AUTOMATION.md) for the other two exports. Docker loopback and n8n Cloud point at other machines. They cannot use the host-only URL directly.

## What is stored and what is verified

- The check API compares up to 32 top-level fields per record. Use names of 1–64 characters beginning with a letter or underscore, then letters, numbers, underscores, dots or hyphens. Nested objects and arrays are compared as complete values. Each normalized JSON record is limited to 32,000 characters after escaping. Use integer minor units for money.
- Use opaque request IDs with up to 96 letters, numbers, underscores, dots, colons or hyphens. Keys are scoped to one purpose. Keep them out of browser code, public workflow exports, shell history and repository files.
- Saved checks retain field names, verdicts, IDs, times, an optional trace link and keyed digests for replay. They omit the submitted field values. **Export verdict** omits the caller's request ID as well. Choose non-sensitive field names and trace labels. Separate features such as agent invocation have their own retention rules.
- The latest 50 checks appear in the history. A link can reopen an older check in the same app. Preview, scripted examples and real app calls have different effects. Preview never creates keys or history.
- An app can submit an incorrect reference or report an inaccurate read. Only the [three dedicated readers](PHASE_6_APPLICATIONS.md) provide an independent return check in these examples. A reported match does not earn that receipt. Arbitrary text, opinion and unsupported claims without a reference need other tests or human review.
