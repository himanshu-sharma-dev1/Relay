# The next Relay MVP

[Start Relay](WORKSPACE.md) · [Product direction](RELAY_ONE.md) · [Current capabilities](RELEASE.md) · [Existing APIs](DEVELOPER.md)

A developer should be able to connect an app, follow a failed request, improve its agent and prove that the receiving app got the right result. The same request should make sense to an engineer investigating latency and an operator deciding whether to return a draft.

## Available now

The [Phase 1 workspace](PHASE_1_WORKSPACE.md) opens with nine shortcuts, a complete tool directory, and links back to saved work. Start in [AI workspace](http://127.0.0.1:1654/?view=home), select a task in **Execution history**, then open the selected run. Use [Connections](http://127.0.0.1:1654/?view=connections) to distinguish records already stored from access available today.

[Phase 2](PHASE_2_CLIENTS.md) adds linked applications and live traces. [Phase 3](PHASE_3_AGENTS.md) adds an agent playground, bounded tool selection, MCP reads and selective memory. [Phase 4](PHASE_4_EVALUATION.md) adds scored trace reviews, a prompt optimizer and reversible releases. [Phase 5](PHASE_5_AUTOMATION.md) adds versioned workflows and synthetic n8n delivery. [Phase 6](PHASE_6_APPLICATIONS.md) connects three separately running SDK applications through approval, collection and read-back. The existing features in each starting point column remain usable independently. A hosted generation requires an explicit action and a configured Gemini key. The [workspace guide](WORKSPACE.md) includes a path that uses no hosted calls.

## Build sequence

This roadmap extends the [original eight weeks](IMPLEMENTATION_PLAN.md). It describes product work. A target listed below is a plan until the linked guide or the release notes identify it as implemented. The effort estimates assume one engineer working on the MVP and existing access to the named services. They exclude production rollout.

| Phase | What the user will do | Starting point | Estimated effort |
| --- | --- | --- | --- |
| [1. Workspace and navigation](PHASE_1_WORKSPACE.md) | Find a project and resume its actual work in two clicks | 28 destinations, four guided tours and a workspace snapshot | 2–3 days |
| [2. Clients and live traces](PHASE_2_CLIENTS.md) | Send a request from a different process and watch its calls arrive | Python, Node, HTTP, LangChain and OpenTelemetry adapters | 4–6 days |
| [3. Agents, prompts and tools](PHASE_3_AGENTS.md) | Compare two instructions on the same input and understand a tool call | Versioned agents, knowledge, chat, pipelines and MCP server | 4–5 days |
| [4. Evaluation and optimization](PHASE_4_EVALUATION.md) | Convert misses into cases and compare proposed fixes on held-out examples | Experiments, a judge, local checks, rescoring and release limits | 4–6 days |
| [5. Workflows and n8n](PHASE_5_AUTOMATION.md) | Build, run, review and verify a workflow across processes | Incident flows, pipeline steps, n8n template and a CRM simulator | 5–7 days |
| [6. Three connected apps](PHASE_6_APPLICATIONS.md) | Use support, build analysis and invoice review outside Relay | Three built-in projects and standalone Fielddesk examples | 5–7 days |

## How the parts fit

```mermaid
flowchart LR
  Client[Application or n8n] -->|invoke| Gateway[Scoped client API]
  Client -->|observe| Spans[Trace intake]
  Gateway --> Agent[Published revision]
  Agent --> Tools[Allowed reads]
  Tools --> Model[Hosted Gemini]
  Model --> Check[Output checks]
  Check --> Review[Operator decision]
  Review --> Destination[Client receipt]
  Destination --> Read[Independent read]
  Spans --> Trace[Trace explorer]
  Check --> Trace
  Trace --> Case[Reviewed example]
  Case --> Experiment[Compare revisions]
  Experiment -->|explicit publication| Agent
  Read --> Outcome[Verified or needs attention]
```

Keep one Django project with domain modules. React renders server evidence and holds unsaved edits. The private profile stores local state in SQLite. Existing PostgreSQL, Redis and Celery services remain available for workspaces that need concurrent workers. The first live views can use the existing streaming response and bounded polling. Introduce additional services only when they solve a measured problem.

| Question | Record that answers it | Rule for connecting records |
| --- | --- | --- |
| What did a client ask for? | Grant and invocation | Scope request ID and replay to the issuing client |
| What actually ran? | Project run, pinned revision and trace | Link using recorded IDs. Preserve the original model and instructions |
| What information was available? | Source fingerprint and saved references | Reuse captured passages when inspecting a historical response |
| Did it satisfy the task? | Checks, judge result, operator review | Keep independent verdicts visible even when they disagree |
| Did a change help? | Dataset, experiment, cells and release decision | Compare the same cases and account for missing and failed cells |
| Did the output arrive? | Enquiry, delivery attempt and destination observation | Require a fresh read against the expected revision |
| Who can act? | Workspace, actor, role and grant | Check access on the server on every read and transition |

An application identity, a task kind and an environment are three different things. Phase 1 uses the existing task kinds. Phase 2 gives outside applications their own identity so two support apps can be analyzed separately. Shared resources must say which workspace they describe.

## Order of integrations

1. Start with the local browser, standalone Fielddesk, read-only GitHub Actions and hosted Gemini. Keep one click from each aggregate to its evidence.
2. Prioritize HTTP, Python, TypeScript, Gemini instrumentation, LangChain, LangGraph and OTLP. Make them usable from an existing service without migrating its orchestration to Relay.
3. Add selected MCP tools and one full n8n round trip. Preserve the local sandbox and require explicit connection information for another instance.
4. Add FastAPI and Django middleware, PostgreSQL reads and opted-in Slack, Gmail or Sheets actions when a specific app needs them. A configured endpoint alone never earns a verified badge.
5. Explore Zapier, Make and CrewAI after the HTTP contract is stable. Record actual capability and a last successful exchange for each adapter.

## Capability map

| Reference | Existing Relay building block | Next outcome | Later parity work |
| --- | --- | --- | --- |
| Langfuse | Stage traces, cost estimates and feedback | Parent and child spans, sessions and a live project timeline | Cohort dashboards, budget alarms and trace sampling |
| LangSmith | Labeled cases and version comparisons | Failed trace to repeatable test with a change report | Team annotation queues and dataset branches |
| LangGraph | Investigation graph and approval checkpoints | Inspectable tool decisions and resumable runs | Multi-agent delegation with bounded steps |
| Promptfoo | Deterministic assertions and release limits | Reviewable prompt alternatives tested on fixed cases | Scheduled benchmark comparisons and custom evaluator extensions |
| n8n and Make | Local handoff, import previews and API client | Trigger a selected workflow and verify its result | Reusable connector credentials, richer trigger catalog |
| MCP | Scoped tools exposed over stdio | Discover and exercise approved external reads | Shared server catalog and managed permissions |

The comparison covers selected workflows. Full parity with these products is outside the current MVP. For the MVP, show a real request crossing each boundary before adding another navigation destination.

## Demonstration that ties the phases together

Use a fictional parcel damage question. Show a response that cites the handbook but omits a useful answer. Inspect the original request, evidence, prompt, trace and failure. Capture a labeled case. Compare a proposed revision against the original. With an eligible release and human approval, invoke the published version from a client and read its receipt. Finally open the invoice with an inconsistent printed total and explain why a high extraction score cannot authorize a return.

Keep the demo inspectable without spending quota. Reopening records, exploring a chart, previewing routing rules and replaying saved checks should incur no provider calls. New generations, judge calls and prompt proposals must show the model and maximum request count before the user starts them.
