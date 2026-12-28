# Observe · trace evidence and inference cost

[Product direction](RELAY_ONE.md) · [Build](BUILD.md) · [Evaluate](EVALUATE.md)

## Trace explorer

Open **Trace explorer** in the personal workspace. Filter the latest 250 project and custom agent runs by source text in the title, prompt, answer, note, task or outcome. Select a bar to open its waterfall. The browser receives newline-delimited stage events as generation and judgment run. The completed report is saved as a unit. This MVP streams stage progress. Token-by-token text and resumable streaming remain future work. A disconnected browser can interrupt processing.

**Cost & usage** groups by agent, task, model or UTC day. The p95 uses nearest rank among selected runs. Estimates include only fully priced runs, while token totals use stages with complete counts. The local daily counter includes reserved attempts from other workspace tools. **Review queue** saves a private rating and note. It cannot override checks, send drafts or change publication. The **Agent lab traces** tab shows the latest 30 investigations and their tool results, with project spend kept separate.

### App traces and receipts

[Developer hub](DEVELOPER.md) lists the latest 100 app traces per workspace. The Python context manager, LangChain callback, Node.js client and OpenTelemetry receiver accept external timing metadata. Select a trace to inspect parent and child durations, model usage and failures. A partial OpenTelemetry trace can acquire missing parents in a later upload. Refresh after the exporter flushes. Client-reported timing and usage have a separate total to avoid charging the same generation twice.

The **Client requests** view identifies the request that reached a published revision. Select the trace button to open the exact run, even if it has aged out of the normal 250-run window. Replays and receipt reads are counted separately. The receipt is an application response. For a reviewed Fielddesk handoff, check the independent result file.

## Current trace contract

Open **AI projects → Observe**. The last 60 accessible project records supply history. Select a run to inspect its instructions, normalized output, outcome, checks and stage waterfall. Export the selected trace as JSON. The original pasted text stays out of the trace record, but prompts and generated results can contain confidential details. Keep exports private.

| Signal | Meaning | Caveat |
| --- | --- | --- |
| Local preparation | Policy retrieval, invoice text preparation or normalized build evidence | Excludes the prior GitHub sync and browser upload |
| Generate | Time around budget reservation and Gemini request | Includes network overhead |
| Verify fields | Required keys and task-specific independent checks | A pass establishes only those checks |
| Judge | Optional scoring request to the selected Gemini judge | A missing score stays unavailable |
| Run time | Wall duration of the processing pipeline | Excludes human review and the later Fielddesk handoff |
| Tokens | Sum of provider-reported prompt and completion counts across model stages | If a required count is absent the aggregate is unavailable |
| Estimated USD | Sum of per-stage standard text estimates | Excludes caching discounts, credits, tax, free tiers and unrelated calls |

Relay multiplies reported tokens by the [standard Gemini text prices](https://aistudio.google.com/docs/pricing) in USD per million tokens. Generation and judge stages use their own model’s rates.

| Hosted model | Input | Output |
| --- | ---: | ---: |
| Gemini 3.5 Flash-Lite | 0.30 | 2.50 |
| Gemini 3.1 Flash-Lite | 0.25 | 1.50 |
| Gemini 2.5 Flash-Lite (historical) | 0.10 | 0.40 |

This is a reference estimate. The provider account determines actual charges. Unknown models show a dash. Retain historic recorded amounts when a rate changes.

[Agent lab](AGENT_LAB.md) has its own trace of read tools, elapsed time and reported usage. [Build monitor](BUILD_MONITOR.md) has job timings. They are separate evidence stores today. A flow rehearsal has no inference cost because it traverses deterministic rules.

## Proposed common event contract

Every event has a workspace, stable trace ID, span ID, optional parent, monotonic sequence, stage type, timestamp, status, sanitized attributes and schema version. Keep original inputs behind a reference with retention and access controls. Distinguish model requests, attempts, retries and the logical user task.

- Model spans record provider and model version, prompt revision, response outcome, time to first output, input, cached, reasoning and output tokens, pricing table version and estimate. Avoid counting reasoning twice when the provider already includes it in output.
- Retrieval spans record corpus revision, query fingerprint, filters, ranked references, scores and citation identifiers. Never expose inaccessible text through diagnostics.
- Tool spans record a grant ID, redacted arguments, external request reference, duration, number of attempts and result classification.
- Human and destination spans capture reviewer identity, approval revision, expected change, receipt and independent verification. Human waiting time is tracked separately from compute time.

### Live execution

Persist transitions before sending updates. A worker appends events. Server-sent events deliver a cursor to the browser. On reconnect, fetch events after the last acknowledged sequence and continue streaming. Cancel marks intent, stops unstarted stages and reconciles already-issued writes. Build the waterfall from stored timestamps. A disconnected browser must never restart generation.

### Developer SDK and OpenTelemetry

The SDK and OTLP HTTP ingress are available now. Future work includes propagating context across Celery task headers, per-record rejection details, sampling controls and outbound OTLP export. External applications opt into instrumentation explicitly.

### Operator views

| View | Drill-down |
| --- | --- |
| Live runs | Queued, running, awaiting review, blocked, failed and completed tasks with timestamps |
| Sessions | Chronological tasks and tool calls grouped by an opaque application-supplied session ID |
| Latency | p50, p95 and p99 by model, revision and tool alongside sample size and error rate |
| Cost | Per project, model and tenant, cost per verified outcome and unpriced call count |
| Quality | Field failure rates, missing citations, judge disagreements and reviewer overrides |
| Reliability | Unverified writes, stale probes, retry frequency and duplicate delivery signals |

### Acceptance

A simulated stream interruption must resume the original trace without billing another generation. A delayed child event must attach to its original parent. A missing usage report must never appear as free inference. Validate cost against a fixed token fixture and reconcile a sampled invoice before describing estimates as accounting. Confirm that exported JSON and SDK events contain no credentials.
