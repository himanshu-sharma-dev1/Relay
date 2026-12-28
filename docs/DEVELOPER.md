# Connect an app to Relay

[Start the private workspace](PROJECTS.md) · [Python client](../clients/python/relay_sdk/client.py) · [Evidence and estimates](OBSERVE.md)

Use the paired [Developer hub](http://127.0.0.1:1654/?view=developer) on the same machine. This is a private development API. The sample automation workspace on port 8765 has no access to private agent credentials.

## Choose a permission

| Permission | Operations | What the caller can learn |
| --- | --- | --- |
| Invoke a published agent | `status`, `invoke`, `receipt` | Client label, pinned version, generated output, stage timing, checks, judge and token counts |
| Write app traces | `status`, `traces` | Its permission and a receipt for the submitted metadata |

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

## MCP over stdio

Install the [optional bridge](../clients/python/relay_sdk/mcp_server.py) with `python -m pip install "./clients/python[mcp]"`. Start `relay-mcp` as a local stdio server in a compatible host. Point the host to the executable from that environment and have it inherit the invocation key. Do not embed the key in a configuration file committed to a repository.

```json
{"mcpServers":{"relay":{"command":"relay-mcp","args":[]}}}
```

The host can list and call `relay_status`, `relay_invoke` and `relay_receipt`. Keep the host’s confirmation enabled for inference. This adapter exposes the pinned local agent to MCP clients. Arbitrary remote server discovery and command execution are outside this MVP.

## Local n8n and the separate lab

Import the [manual workflow](../examples/n8n-agent.json) into n8n running directly on the same machine. Create an HTTP Header Auth credential. Name the header `Authorization` and set its value to `Bearer` plus a space and the invocation key. Assign it to both HTTP nodes. Run manually and compare the response of **Ask Relay** with **Read saved receipt**. Inspect the `passed` value. The workflow uses its execution ID for a new request. It does not send replies. A container or cloud service has a different loopback address.

The [automated handoff lab](RUNBOOK.md) uses an isolated n8n instance, a simulated CRM and synthetic records. Its workflow is independent of the private Gemini API. Hosted Zapier and Make cannot reach this local-only endpoint. No public tunnel, remote webhook or hosted account is configured by the launcher.
