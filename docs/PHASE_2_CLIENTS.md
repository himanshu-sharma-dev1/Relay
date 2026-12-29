# Phase 2 · Connect an existing app and watch it run

[Roadmap](NEXT_MVP.md) · [Previous phase](PHASE_1_WORKSPACE.md) · [Next phase](PHASE_3_AGENTS.md) · [Current integration guide](DEVELOPER.md)

## User outcome

A developer with an existing Django service, Node backend or LangGraph agent can keep that application running in its own process. They can either call a published Relay agent or send observations about their existing agent. A request should be visible in Relay while work is happening, with a link back to the client’s receipt.

## MVP status

Implemented in Developer hub and **Trace explorer → Live apps**. Register an app for each environment. Issue one key per capability. Test a key, send a synthetic trace ping or run the linked examples. The event feed uses a persisted change cursor with a 100-trace window and visible-tab polling. The filter bar includes application, environment, session, correlation, outcome, model, linked task, agent, version, time and signals. Latency excludes incomplete traces. The zoomable waterfall links back to the exact client request and project run when both clients present matching context.

Python and Node clients preserve caller results on automatic export failure. The Python package includes an optional Google GenAI wrapper, Django and ASGI middleware and LangChain callbacks. The Node client includes async context propagation and HTTP middleware. A trace exporter may report an error even when the request succeeded. Exact SDK metadata, usage semantics and replay instructions are in the [developer guide](DEVELOPER.md).

The MVP uses a session ID on stored events. There is no dedicated analytics store, background agent daemon or remote key broker. Streaming the live index over SSE, off-machine SDK access and global alert subscriptions remain later work. The implementation plan below also describes that later work.

## Existing surface

The [gateway](../apps/gateway/views.py) supports status, invocation, receipt lookup and trace ingestion under `/api/v1/sdk/`. The [OTLP receiver](../apps/gateway/otlp.py) accepts uncompressed protobuf over HTTP at `/api/v1/otlp/v1/traces`. Client grants separate invocation and ingestion. Invocation keys bind to a published revision. Revocation preserves historical activity. A client reading an invocation confirms Relay stored it. Only a separate destination check confirms delivery.

Run the [Python client](../examples/fielddesk/connected.py) or [Node client](../examples/fielddesk/connected.mjs) with explicit permission for each scope. The [LangChain example](../examples/fielddesk/observed.py) and [OpenTelemetry example](../examples/fielddesk/otel.py) give a no-inference path. The private listener is on loopback. An application on another host or inside a container needs a reachable authenticated endpoint.

## What to implement

### 1. Application identity and onboarding

Extend [the gateway records](../apps/gateway/models.py) with an application owned by a workspace. Give it a display name, environment and stable ID. A grant belongs to one application and retains its existing permission. Keep old clients in a clearly labeled unassigned group until the operator links them. Never group clients by a guessed name. Separate dev and production data.

In [Developer hub](../frontend/src/developer/Developer.tsx), ask whether the client will **run a published agent**, **report an existing app** or do both. For each selected capability, show a relevant sample and a one-time secret. Show a sequence with timestamps for key created, status checked, first request stored, first trace received and first receipt read. Keep a retired client searchable. Permit a local trace-only ping that spends no model quota and is clearly labeled as a connectivity check.

### 2. One request across processes

Use an application-level correlation ID in addition to the invocation key and the W3C trace ID. Verify scope before associating a trace and a run. Do not join records just because two apps used the same request ID. Carry these references across the client, intake, pipeline and any receipt.

| Proposed record | Fields to preserve | Why |
| --- | --- | --- |
| Session | Application, environment, client session ID, first and latest event | Follow a conversation without copying its text |
| Trace | Application, trace ID, optional session and invocation links, root span, timing, outcome | Identify one top-level operation |
| Span | Trace, span ID, parent ID, kind, start, duration, error category, attempt | Rebuild a call tree including retries and parallel work |
| Model usage | Provider model, input, output, cached and reasoning tokens when returned, first token time | Attribute usage to the correct call |
| Delivery | Request ID, receipt read time, independent verification state and evidence revision | Distinguish execution from receipt and final effect |

Keep the current JSON trace payload for low-volume intake. Normalize summaries for filtering before introducing a second analytics store. Keep invocation replay behavior intact. An identical retry returns the stored result. A changed body with the same ID must be rejected.

### 3. SDK and integration order

| Client | Existing hook | Next work | Visible proof |
| --- | --- | --- | --- |
| Python | [Client and decorators](../clients/python/relay_sdk/tracing.py) | Async propagation, context manager for one request and flush diagnostics | A function, tool and model form one tree |
| TypeScript | [Node client](../clients/node/index.mjs) | Async context and middleware with typed span attributes | An HTTP call is nested under its parent request |
| Gemini | Relay’s own generation trace | Opt-in wrapper around the official client, with streaming usage where available | One generation, one charge and visible first-token timing |
| LangChain and LangGraph | [RelayCallback](../clients/python/relay_sdk/langchain.py) | Preserve parallel branches, tool errors, node IDs and cancellation | Expand a branch and inspect the failed step |
| OpenTelemetry | HTTP protobuf receiver | Handle delayed fragments, expose incomplete traces, document attribute mapping | Two exports merge into the same tree |
| FastAPI and Django | Generic decorators | Optional request middleware excluding health checks and credential routes | Service route and child calls share the same session |

For the first pass, send only allowed labels and usage. Never export headers, access tokens, full prompts, customer messages or tool outputs by default. An application receiving a telemetry error must still get its own function result. Retry telemetry independently from business execution.

### 4. Live views

Add a live mode to [Trace explorer](../frontend/src/observe/Explorer.tsx). Build the initial table from persisted records. Request changes after a stable cursor with short polling while visible, then support server-sent events for larger streams. Bound the in-memory window. Pause updates when the operator inspects a row and show how many newer rows are available. Resume without resetting filters.

Add filters for app, environment, task, agent, version, session, model, status and time window. Open a waterfall with zoom, parent and child timing, tool calls, HTTP results, model usage and checks. A delayed span may update a trace. Selecting it must preserve the original event time.

### 5. Make numbers explainable

- Count root requests once per client operation. Track retries, transport errors and model calls separately.
- Compute p50, p95 and p99 on completed durations. Show sample size, time window and missing timing. Do not add parallel child lengths to calculate end-to-end latency.
- Report time to first token only for streams where that event was actually captured.
- Price model spans once using the captured model and rate. Missing usage stays unknown. Replayed receipts incur no new generation. Separate external estimates from Relay’s own charges.
- Add drill-downs for tool failures, token outliers, failed checks and budget thresholds. Keep operator alerts local until a notification channel is explicitly connected.

## What to show

Start with an empty application in Developer hub. Send a trace from the standalone Python example. Watch it appear, expand its steps and open the equivalent Node sample. Then use an invocation grant to call an approved version, read its receipt, and retry the same request ID. Show one saved generation and a larger replay count. Revoke the test permission and confirm that old evidence remains accessible to the workspace while a new request is denied.

This phase is useful when an engineer can find a client’s slow or failed request without opening its application database. The next phase uses those traces to improve the instructions and tools behind the request.
