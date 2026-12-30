# Connect an app to Relay

[Start the private workspace](PROJECTS.md) · [Python client](../clients/python/relay_sdk/client.py) · [Node.js client](../clients/node/index.mjs) · [Evidence and estimates](OBSERVE.md)

Use the paired [Developer hub](http://127.0.0.1:1654/?view=developer) on the same machine. This is a private development API. The sample automation workspace on port 8765 has no access to private agent credentials.

**Start here for existing applications** · [Compare your own JSON, export timings or send an n8n request](CONNECT_APP.md). Data checks use their own application-bound key. A check key cannot invoke an agent, send traces, sign in or authorize a write.

## Download a starter

1. Open **Developer hub → Clients**, register your application and choose its environment. Select it to download the Python or Node starter. Each ZIP includes the SDK, a command, a README and a configuration containing the local port, application ID and practice flag. Keys, request history and names never enter the archive.
2. Extract the files on the same machine. Issue a trace key for that application and set `RELAY_TRACE_KEY` in the server process environment. Run `python start.py trace` or `node start.mjs trace`. The local calculation emits four timing spans and uses zero model calls. Open the returned link in your paired browser.
3. To use your own code, replace the calculation and keep the static span labels. Use opaque session and correlation IDs. Inspect **Trace explorer → Live apps** to confirm receipt. A trace without an agent request can still be useful.
4. For an optional hosted call, publish a text agent and issue an invocation key for that same application. Set `RELAY_CLIENT_KEY` separately. Review the input and agent settings, then run `python start.py invoke sample-001 < question.txt` or `node start.mjs invoke sample-001 < question.txt`. In a private workspace this can spend Gemini quota. With the practice starter, responses are scripted.
5. Use `receipt sample-001` to read the saved result. Reuse that ID only for the identical request. A replay can produce another app trace but no new generation. Revoke disposable keys when finished.

The sample checks each key's scope and application. It rejects keys reserved for reviewed returns. To return a draft to a destination, use the record contract below. Keep secrets in the server process. The download route requires a paired owner session and a registered application.

## Reviewed returns

Use [the three example apps](PHASE_6_APPLICATIONS.md) to exercise a verified destination. Normal SDK invocations continue to work without a destination. A successful invocation or a client reading its response alone gives no evidence of a change in another system.

For a configured reader, register an application in **Developer hub**. Issue an invoke key pinned to the matching published revision and destination. The support assistant needs a team field and a knowledge document. A build agent takes normalized evidence from the app and uses no extra tools. A trace key for the same application can attach client timing to the invocation.

```python
# The caller already owns this source. Persist the request ID on that record.
result = client.invoke(text, request_id=key, record={"id": source_id, "version": version})
# If the connection drops, recover with client.receipt(key).
# After a reviewer checks and approves this draft in Relay:
delivery = client.pull(key)
if delivery["receipt"]:
    # Your application must validate and commit this exact result once.
    save_if_current_and_matching(result, delivery["receipt"])
    observed = client.verify(key)
```

`save_if_current_and_matching` represents application code. See [accept](../examples/connected/store.py) and the [Node implementation](../examples/connected/invoices.mjs). In Node use `client.invoke(text, key, { record: { id, version } })`, `client.pull(key)` and `client.verify(key)`. Reuse a stable key only for the same request and revision. Inspect the new source if it changes. A prompt trial creates a separate draft revision.

The destination is selected on the server. The three loopback readers use `RELAY_SUPPORT_READER`, `RELAY_DEVOPS_READER` and `RELAY_INVOICE_READER` respectively. Each corresponding app uses its matching `RELAY_READ_KEY` for the read endpoint and separate client keys for SDK calls. The launcher manages these values. Clients cannot supply an arbitrary URL. Each reader must return JSON with exactly `source` (id, text, version) and `receipt` (null or the saved payload) to a bearer-authenticated GET on `/relay/records/{id}`.

The reviewer inspects the record in **Approvals**. A five-minute signed preview binds the exact decision to the source and run. Approval permits collection for 30 minutes. The receiving app stores the approved draft before requesting verification. Relay independently re-reads the source and result, including the decision identifier. An unavailable reader reports unknown. Conflicts, changed inputs and held results cannot produce a new receipt.

## Trace a request across processes

1. In **Clients** choose **Register application**, enter a service name and choose its environment. Issue a trace key. Select **Test key**, then **Send trace ping**. Open **Watch app traces** to find the labeled connectivity check. These actions use no model calls.
2. To run a hosted agent as well, select the same application and issue a second key with permission to invoke the published version. Keep each key in the server environment. The [Python](../examples/fielddesk/connected.py) and [Node](../examples/fielddesk/connected.mjs) examples check that both keys belong to the same app before adding an invocation link.
3. Use a fresh stable request ID. Keep the session and correlation IDs fixed on retries. The client sends the returned invocation number and those same IDs with its trace. Relay validates the application, workspace and both identifiers. Legacy keys remain unassigned until you explicitly attach them. The assignment also places historical events in that application.
4. In [Live apps](http://127.0.0.1:1654/?view=traces&focus=live) select a trace to pause, inspect a child operation and follow the receipt. A received trace describes client timing. The linked project run accounts for Relay generation. A verified destination requires its own read. Use **Show updates** to resume.

The window contains up to 100 matching traces. Timing percentiles use one duration per completed root. Usage comes from model spans with reported counts and a matching price. Cached and reasoning counts are breakdowns. The Python Gemini wrapper adds separately reported thought tokens to output once. The wrapper only measures time to first text when an actual text chunk arrives. Costs use the standard text estimate and exclude special pricing. The SDK never sends message bodies by default.

Optional links use `session_id`, `correlation_id` and the integer `invocation` returned by the SDK. Keep these identifiers free of personal text. Span metadata supports `node`, `attempt`, an error category, HTTP `status`, and model `first_token_ms`, `cached` and `reasoning`. The [ASGI and Django adapters](../clients/python/relay_sdk/middleware.py) require route prefixes. The [Gemini wrapper](../clients/python/relay_sdk/gemini.py) accepts an existing server-side Google client. The Integration guide includes snippets for both.

Python automatic export sets `trace.error` when delivery fails. Retry the frozen envelope with `trace.send()`. Node returns the function result with a null receipt and an error on export failure. Direct calls to `submit` still surface errors. Do not run the business operation again just to repair telemetry.

## Choose a permission

| Permission | Operations | What the caller can learn |
| --- | --- | --- |
| Invoke a published agent | `status`, `invoke`, `receipt` | Client label, pinned version, generated output, stage timing, checks, judge and token counts |
| Write app traces | `status`, `traces` and the OTLP/HTTP receiver | Its permission and a receipt for the submitted metadata |

1. In **Agent studio** save and publish a custom assistant, support or invoice version. A trace-only client needs no agent. Keep repository inspection inside the signed-in workspace.
2. Select **Developer hub → Clients**, choose a permission, give it a name and create the key. Copy it once. Test key only reads status. A new grant is issued for each client. Relay stores a fingerprint of the randomly generated secret.
3. Give only the needed key to your local process. For a private shell, use a hidden prompt like the one below. Set `RELAY_TRACE_KEY` separately for a trace grant. Keep both out of your Git checkout, screenshots, browser bundles and workflow exports. Relay's Gemini and GitHub credentials stay with the server.
4. Test with **Request tester** or the examples below. The tester omits session cookies and sends only the scoped key. **App traces** shows received timing data. Model responses also appear in **Trace explorer**.
5. Revoke the key to block subsequent requests. Unpublishing or switching versions suspends grants on a previous version. Republish it to resume those grants. Revoked keys stay revoked. Saved traces and prior local results remain visible to the workspace owner.

```sh
# zsh
read -rs "RELAY_CLIENT_KEY?Relay invocation key "
export RELAY_CLIENT_KEY
read -rs "RELAY_TRACE_KEY?Relay trace key "
export RELAY_TRACE_KEY
```

Any holder of an invocation key may consume the local request allowance and obtain agent outputs that reflect attached documents and other read tools. Only connect trusted processes to a carefully scoped version. Review your agent and its sources before granting access. An external invocation is a deliberate send to Gemini.

## HTTP contract

Send a JSON object by POST to `http://127.0.0.1:1654/api/v1/sdk/<operation>`. Set `Authorization` to `Bearer` followed by a space and the Relay key. Include `Content-Type: application/json`. The SDK restricts destinations to IPv4 loopback. The personal server also checks the host, caller address, account, published version and key.

| Operation | Body | Response |
| --- | --- | --- |
| `status` | `{}` | Active permission and pinned agent details |
| `invoke` | `{"request_id":"order-01","text":"My parcel arrived damaged."}` | Run ID, output, checks, passed, model, trace and optional score |
| `receipt` | `{"request_id":"order-01"}` | Same saved result under that key |
| `traces` | Named trace with elapsed milliseconds and 1–150 spans | Stored trace ID and span count |

Choose a unique request ID up front. Keep it for read-back. The same key, ID and text yield the existing result, including a provider failure. A changed input with the same ID conflicts. If a connection drops, read the receipt first. A 409 can mean processing has not completed. Inspect the local run history before deliberately retrying with a new ID. HTTP success only means Relay supplied a receipt. Check `passed`, individual checks, and any stage errors before relying on an answer.

### Check what the client received

In **Developer hub → Client requests**, search the latest 100 invocations by client, ID, agent, model or run number. Open a trace from its row. A replay reuses the stored result for the same key, request ID and text. A receipt read records a successful lookup on the separate receipt endpoint. The client still needs to compare the two responses. Earlier versions did not track these counts. Zero recorded reads cannot establish that the application failed to receive the first response.

If an invocation disconnects, look up the same ID. A reserved request without a result can return 409. Inspect it before retrying. A revoked key cannot read receipts. Changing the published version disables invocation keys pinned to other revisions. Publishing an earlier version can restore access for its unrevoked keys.

## Node.js and TypeScript

The [Node client](../clients/node/index.mjs) has no third-party runtime dependency. It includes [TypeScript declarations](../clients/node/index.d.mts). Import it from the checkout or install the local directory into a server project with `npm install /path/to/Relay/clients/node`. Use Node 22+. Keep credentials in server processes.

With the two environment variables above, try the [connected Node example](../examples/fielddesk/connected.mjs) against a published copilot. The first run can call Gemini. The second with identical arguments and credentials replays the result and emits a separate client trace.

```sh
node examples/fielddesk/connected.mjs node-parcel-001 "My parcel arrived damaged."
```

```js
import { RelayClient } from "@relay-local/client"

const agent = new RelayClient()
const observer = new RelayClient({ key: process.env.RELAY_TRACE_KEY })
const { result, receipt } = await observer.trace("Support ticket", async span => {
  const answer = await span("Read result", "http", () => agent.receipt("node-parcel-001"))
  return answer.passed
})
console.log(result, receipt.trace_id)
```

The callback can open nested spans with its first argument. The client transmits names, timing and optional model usage. Function inputs, values returned by the callback and error strings stay in the process. Use generic labels. If trace delivery fails after a model request, check the invocation receipt before sending again.

## Python

From the checkout, install the optional client into a virtual environment.

```sh
python -m pip install ./clients/python
python examples/fielddesk/connected.py "My parcel arrived damaged. How do I report it?" --request-id delivery-001
```

The [connected client](../examples/fielddesk/connected.py) uses both permissions. It normalizes the question, invokes one published agent, reads back its saved response, compares it, and reports a nested trace. The read-back proves what Relay persisted. The [independent Fielddesk file client](../examples/fielddesk/desk.py) is the separate path that proves an operator actually returned a draft.

```python
from relay_sdk import Client

app = Client()
run = app.invoke("My parcel arrived damaged.", request_id="delivery-002")
stored = app.receipt("delivery-002")
print(run == stored, run["passed"], run["run_id"])
```

### Trace Python, LangChain and LangGraph

```python
import os
from relay_sdk import Client, observe

monitor = Client(os.environ["RELAY_TRACE_KEY"])

@observe("Clean text", kind="tool")
def normalize(value):
    return value.strip().lower()

with monitor.trace("Support intake") as trace:
    with trace.span("Prepare question", "chain"):
        normalize("Where is my parcel?")
print(trace.receipt)
```

Use `@monitor.observe("Name")` to create a top-level trace for each function invocation. `@observe` joins an active trace. For a LangChain Core runnable or compiled LangGraph, pass `RelayCallback(trace)` through `config["callbacks"]` during the active context. The [runnable example](../examples/fielddesk/observed.py) contains two deterministic steps and needs no inference.

```sh
python -m pip install "./clients/python[langchain]"
python examples/fielddesk/observed.py
```

Only timing, names, parent indices, failure flags and optional usage are accepted. Do not put sensitive data in labels. Child intervals can overlap. The dashboard keeps client-reported metadata separate from server-side model accounting. For a raw submission use a body like this synthetic shape.

```json
{"name":"Intake","trace_id":"example-01","ms":20,"spans":[{"name":"Route","kind":"chain","start":0,"ms":18},{"name":"Normalize","kind":"tool","parent":0,"start":1,"ms":3}]}
```

## OpenTelemetry over HTTP

Use a trace-only key. The private listener accepts uncompressed binary OTLP/HTTP at `http://127.0.0.1:1654/api/v1/otlp/v1/traces` with `Content-Type: application/x-protobuf` and the same Bearer header. Use that full URL for the traces-specific endpoint in your exporter. The [invoice example](../examples/fielddesk/otel.py) uses the official Python SDK and HTTP exporter. Run it in a client environment with `RELAY_TRACE_KEY` set.

```sh
python -m pip install opentelemetry-sdk opentelemetry-exporter-otlp-proto-http
python examples/fielddesk/otel.py
# After returning sample-3 from Fielddesk, also compare the stored draft
python examples/fielddesk/otel.py --verify-return
```

Look up the printed ID under **Developer hub → App traces**. Each child can arrive in a different request. An absent parent gives a partial tree until the parent arrives. Relay merges spans by grant, trace ID and span ID. Repeating identical span evidence is safe. Reusing an ID for conflicting retained data fails the request. A trace and an upload may each contain up to 150 spans. The HTTP body limit is 128 KiB. Keep batches below both limits.

The receiver keeps IDs, parent links, span names, timing, failure flags and selected model and usage fields. It reads `gen_ai.request.model`, `gen_ai.response.model`, `gen_ai.usage.input_tokens` and `gen_ai.usage.output_tokens` when present. Resource attributes, status messages, events and prompt attributes are discarded before storage. Span names and model strings stay visible. Strip sensitive data at the source. External durations and usage are client reports, excluded from Relay's own model cost totals. Compression, OTLP JSON, gRPC, logs and metrics are outside this receiver.

## MCP over stdio

Install the [optional bridge](../clients/python/relay_sdk/mcp_server.py) with `python -m pip install "./clients/python[mcp]"`. Start `relay-mcp` as a local stdio server in a compatible host. Point the host to the executable from that environment and have it inherit the invocation key. Do not embed the key in a configuration file committed to a repository.

```json
{"mcpServers":{"relay":{"command":"relay-mcp","args":[]}}}
```

The host can list and call `relay_status`, `relay_invoke` and `relay_receipt`. Keep the host’s confirmation enabled for inference. This adapter exposes the pinned local agent to MCP clients. Arbitrary remote server discovery and command execution are outside this MVP.

## Local n8n and the separate lab

Import the [manual workflow](../examples/n8n-agent.json) into n8n running directly on the same machine. Create an HTTP Header Auth credential. Name the header `Authorization` and set its value to `Bearer` plus a space and the invocation key. Assign it to both HTTP nodes. Run manually and compare the response of **Ask Relay** with **Read saved receipt**. Inspect the `passed` value. The workflow uses its execution ID for a new request. It does not send replies. A container or cloud service has a different loopback address.

To queue work without starting inference, open **Flow builder → AI workflows**, select **Webhook inbox**, save it, then choose **Triggers → Download n8n intake**. Use **Issue webhook token** for the saved workflow and configure a Header Auth credential in local n8n. Use `Authorization` as the header name and `Bearer <workflow token>` as its value. Run manually and open **Runs** to inspect the queued parcel. The download contains no credential. The practice and private downloads use their own listener ports. A fresh execution has a new request ID.

The [automated handoff lab](RUNBOOK.md) uses an isolated n8n instance, a simulated CRM and synthetic records. Its workflow is independent of the private Gemini API. Hosted Zapier and Make cannot reach this local-only endpoint. No public tunnel, remote webhook or hosted account is configured by the launcher.
