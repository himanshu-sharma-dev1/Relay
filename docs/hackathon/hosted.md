# Reproduce the invoice disagreement

Start with the [no-key walkthrough](README.md). The following optional check uses hosted Gemini quota. Use a new private test workspace, never a production account. No external return destination is required.

1. Follow the [private launcher setup](../../README.md#start-on-port-1654) and configure hosted Gemini in the private workspace. Keep the API key on the server. Confirm the model is `gemini-3.5-flash-lite` to match the recorded run.
2. Publish an invoice agent with judging enabled and [the default invoice instruction](../../apps/projects/contracts.py). Use “Extract the invoice reference, currency and amounts exactly as printed. Preserve any arithmetic discrepancy. Use null for missing fields.”
3. Create a test application. Issue an invocation key bound to that published revision as described in the [developer guide](../DEVELOPER.md). Set the local client environment variable `RELAY_CLIENT_KEY` privately. This is an application key, distinct from the Gemini key.
4. Run this from the repository root with the private server on port 1654. Choose a fresh request ID for each new experiment. Reuse it within the experiment.

```sh
PYTHONPATH=clients/python .venv/bin/python - <<'PY'
from relay_sdk import Client

client = Client(port=1654)
source = "Invoice DEMO-221\nCurrency USD\nSubtotal 215.00\nTax 10.00\nTotal 275.00"
request_id = "audit-01"

def invoke():
    return client.invoke(source, request_id=request_id,
                         session_id="invoice", correlation_id="v1")

first = invoke()
receipt = client.receipt(request_id)
retry = invoke()
assert first == receipt == retry
print(first["model"], first["passed"], first["judge"], first["checks"])
print("Total in cents", first["output"].get("total"))
assert first["passed"] is False
PY
```

The original observation used temporary SQLite storage on a separate loopback port. This reproduction uses the private launcher's default port and retains its test data. Inspect App outcomes for the run, read and replay. Reading an SDK receipt proves that Relay stored the answer. It does not prove that a destination collected it.

## What would falsify the result?

A different judge score is a variation in model behavior. A passing arithmetic check for the printed amounts, a second model run on exact replay or an automatic ledger write warrants investigation. Check [request records](../../apps/gateway/records.py), [arithmetic](../../apps/projects/contracts.py) and [return handling](../../apps/gateway/returns.py).

## Automated checks without hosted inference

- Run `.venv/bin/python scripts/showcase.py --exercise` with Chrome installed after the [build steps](README.md). This uses temporary data. It checks both the held and corrected invoice. To additionally exercise local n8n use `--n8n-bin /absolute/path/to/n8n` with an installed CLI.
- See the [runbook](../RUNBOOK.md) and [CI workflow](../../.github/workflows/relay.yml) for the database and browser suites. The earlier PostgreSQL suite skipped the opt-in live n8n check. A separate local lab run passed 11 tests with n8n and a simulated CRM.
- The [50-second film](relay.mp4) is a captioned sequence of ten Chromium captures from the scripted workspace, five seconds per frame. It is edited for readability. It makes no timing claim.
