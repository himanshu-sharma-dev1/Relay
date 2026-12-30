# Relay · A decision you can reproduce

**Why I built it.** I wanted a way to catch hallucinated data in an AI result. Building Relay turned up a second problem. A model can copy every number correctly from an inconsistent source. An integration can also change a good answer after it leaves the AI system. Each failure needs a different check.

[Run the release](https://github.com/himanshu-sharma-dev1/Relay/releases/tag/v0.4.0) · [Try the offline casebook](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Invoice-Challenge.html) · [Connect your own data](../CONNECT_APP.md) · [Watch the seven cases](../demos/README.md)

## Three failures, three decisions

| What happened | Evidence | Decision |
| --- | --- | --- |
| A draft invents a free upgrade, changes seat 12A to 4C and omits the cabin | **Connect an app → Compare fields** evaluates a fictional booking using the same rules as the [comparison endpoint](../../apps/gateway/data_checks.py) | Hold before writing. Fix the draft and recheck with a new ID. |
| A [hosted judge](../demos/evidence/invoice.json) scored a faithful extraction 5/5 even though $215 plus $10 cannot equal $275 | **Guided demos → Invoices → Recheck Gemini runs** reevaluates the saved output against the printed source and the equation | Hold until the source is corrected. A different prompt cannot balance it. |
| The corrected seat matches the reference but changes in the SQLite outbox | [FlightDesk](../../examples/flightdesk.py) with `--drift --trace` reports the row it read. The linked trace records the source lookup. | Investigate the receiver. Keep the original result and avoid repeating a write. |

The first two cases concern data correctness. The third concerns delivery. A caller can misreport its read. Relay reserves independent return verification for the support outbox, invoice ledger and build archive where it can read the receiving application separately. The [introductory film](../demos/README.md) shows those applications in a scripted practice workspace.

## Review uncovered a defect in Relay too

1. Codex helped write [20 labeled cases first](https://github.com/himanshu-sharma-dev1/Relay/commit/e53f8abb1c9ca70bdf6fda6d638be267acf66caf). The original verifier matched **16/20**. A balanced invoice with a currency conflict could reach review. Two malformed duplicates slipped through. One valid document was held.
2. The [fix](https://github.com/himanshu-sharma-dev1/Relay/commit/75a3d20eca6bff4ca7537ccde702f31821b49fe3) checked labeled lines before parsing values. It also rechecked pending approvals before collection. The same set then matched **20/20**. [Reproduction commands](invoice-review.md) use the standard library and require no model.
3. An imported n8n workflow failed at execution. Changing the generated expression kept nested JSON delimiters apart. The [browser exercise](../../frontend/connected.e2e.mjs) now checks the actual file. The [CLI exercise](../../scripts/example_n8n.py) imports four files and confirms the effects at the receiver.

These are fixed regression cases, including one saved hosted result. They do not estimate accuracy on unseen documents or time saved by people. A reviewable draft still needs an authorized person.

## Eight stages in the repository

| Stage | How Codex was used | Inspect |
| --- | --- | --- |
| Understand | Compare the evidence in a successful automation with what a receiver can actually confirm. Narrow the goal to an observable discrepancy. | [Problem and boundaries](../FEATURES.md) |
| Plan | Translate the question into an input, expectation, execution and separate read. Capture what stays unknown. | [First commit](https://github.com/himanshu-sharma-dev1/Relay/commit/47488eb) · [Architecture](../ARCHITECTURE.md) |
| Build | Implement versioned agents, independent local clients and a general JSON contract for existing applications. | [Three readers](https://github.com/himanshu-sharma-dev1/Relay/commit/0c10bff) · [App integration](https://github.com/himanshu-sharma-dev1/Relay/commit/e5e26fb8836e9322f2110b64c0f3998ecc344182) |
| Test | Exercise incorrect drafts, retries, mismatched destinations, revoked keys, cross-application isolation and redaction. | [Field checks](../../tests/test_data_checks.py) · [Browser](../../frontend/checks.e2e.mjs) |
| Review | Trace a false acceptance from the parser through uncollected approvals. Preserve completed receipts and verify the correction. | [Review log and baseline](invoice-review.md) · [Return tests](../../tests/test_returns.py) |
| Document | Separate hosted calls, captured outputs, scripted runs and rules. Record a walkthrough another developer can run. | [Hosted record](showcase.md) · [Connection instructions](../CONNECT_APP.md) |
| Ship | Prepare tagged source, a portable exercise, the guided release and a narrated demonstration. | [Releases](https://github.com/himanshu-sharma-dev1/Relay/releases) · [Earlier review](https://github.com/himanshu-sharma-dev1/Relay/pull/1) |
| Automate | Re-run the same controls in the existing repository checks. Keep hosted calls outside CI. | [Checks](../../scripts/check.sh) · [Demo review skill](../../.agents/skills/relay-demo-review/SKILL.md) · [Actions](https://github.com/himanshu-sharma-dev1/Relay/actions) |

## Where model judgment belongs

[Follow an interrupted audit through its resumption and repeat the checks](effort.md). The same five tests run at the connector revision and at v0.4.0. A [follow-up experiment](effort.md#would-a-perfect-score-requirement-work) replaces the judge on nine saved answers and changes a correct route as a control.

The development logs identify `gpt-6.3-astra` as the coding model. The following examples use local timestamps in India. The fit assessment is retrospective. The labels alone cannot establish who selected a setting or why.

| Recorded setting | Work | What established the result |
| --- | --- | --- |
| Medium · 27 Dec, 22:14 | Compare the original concept to existing automation products | A bounded product question and the [initial plan](../IMPLEMENTATION_PLAN.md) |
| High · 28 Dec, 00:04 | Audit whether the demo worked across UI, API and persistence | Follow an operation to a stored result. Track remaining limits in the [release guide](../RELEASE.md). |
| Persistent · 30 Dec, 12:44 | Reproduce the invoice error and build the generic integration | This is a session mode. The corrected decisions are checked by Python, browser assertions and a real local n8n CLI. |

The application uses **Gemini 3.5 Flash Lite** for hosted generation and optional scoring. Three of the nine [archived responses](showcase.md) have no judge score. A missing score remains unavailable. The offline casebook uses no model at all. Replaying old outputs isolates the verifier change from variability in the model. Separate live calls are appropriate when checking the hosted provider itself.

## Run the verification

From the source root on macOS or Linux with Python 3.12, uv, Node.js 22.17+, npm and Chrome installed, run the following.

```sh
python3 -IS scripts/check_invoices.py
bash "Relay Examples.command" --exercise
RELAY_TEST_TEAM=1 bash scripts/check.sh
```

With a local n8n executable installed, append `--n8n-bin /absolute/path/to/n8n` to the exercise command. It uses a disposable profile. [The runbook](../RUNBOOK.md) separates SQLite, PostgreSQL, the local n8n sandbox and optional hosted tests. A source archive has no Git history. Clone the public repository to rerun the old verifier against the same labels.

## Testing the idea outside the original examples

The same field check now handles two different APIs. Shopify’s public demo store returned CAD. A draft switched currencies and added a discount. Hugging Face returned a declared task. The second draft changed it and added an unsupported context window. The incorrect drafts were intentional. Hosted Gemini suggested both corrections. Local comparisons rechecked each proposal.

[Storefront input and output](../demos/evidence/shopify.json) · [Hub input and output](../demos/evidence/huggingface.json) · [Source adapters](../../apps/connectors/catalog_sources.py) · [Behavior tests](../../tests/test_service_checks.py) · [Reproduce the exercise](../CATALOG_CHECKS.md)

The new cases also exposed a review problem. The proposed listing appeared beneath the original draft, pushing its action below a laptop screen. Moving the proposal next to the source table kept the original hold visible. Controlled responses exercise an unavailable provider and a proposal that still fails. The recorded proposals can only be reused with their own inputs. Replays do not issue a new hosted request.
