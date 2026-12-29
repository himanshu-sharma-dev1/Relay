# Relay One · product direction

**Can we prove an AI workflow did the right thing, at an acceptable cost, before we trust it with the next request?** Relay gives an engineer a place to run a task, see exactly what happened, compare an alternative and verify a handoff. The operator can withhold a result even when the model is confident.

See the [next six phases](NEXT_MVP.md) for implementation order, product examples and the distinction between current and planned integrations.

Start with the [private workspace tutorial](WORKSPACE.md) or the [three runnable projects](PROJECTS.md). The [first eight weeks](IMPLEMENTATION_PLAN.md) describe the original enquiry verification foundation. The table distinguishes the shipped MVP from future work.

## Who uses it

| User | Decision | Evidence needed |
| --- | --- | --- |
| Engineer on call | Where should I look first? | A reproducible build reference, failing job and step, known gaps in log access |
| Support lead | Can I use this reply? | A policy citation, applicable route, original question and proposed draft |
| Finance operator | Should this document enter the next queue? | Source fields, arithmetic checks, exceptions, reviewer and receipt |
| AI engineer | Should I ship prompt B? | Same-input runs, labeled cases, cost, latency, regressions and independent checks |
| Automation consultant | Did my client's workflow actually complete? | Stable source identifier, workflow attempts and an independent read from the destination |

The recurring failure is a misleading success signal. A workflow returns 200 while an owner is missing. An extractor earns full credit for copying a total that is wrong. A build assistant names a failed step without knowing the cause. Relay keeps each claim separate.

## The four stages

| Stage | Working now | Future work |
| --- | --- | --- |
| [Build](BUILD.md) | Versioned agents, prompt variables and diffs, cited chat, read tools, conditional pipelines and LangGraph investigations | Share governed templates across workspaces |
| [Observe](OBSERVE.md) | Streamed stage progress, searchable traces, token and cost breakdowns, feedback, client replays and imported spans | Reconnect to a generation after a worker restart with a durable event cursor |
| [Evaluate](EVALUATE.md) | Typed field checks, separate Gemini judge profiles, labeled experiments, interactive and offline release checks | Independently held-out benchmarks and blinded human calibration |
| [Operate](OPERATE.md) | Local publication and rollback, checked handoff, approval and read-back, signed intake, incident playbooks | Reconcile uncertain production writes through approved vendor-specific contracts |
| Connect | [Python, Node.js, LangChain, OpenTelemetry, MCP and n8n](DEVELOPER.md), [plugins](PLUGINS.md), [GitHub](BUILD_MONITOR.md) and [Fielddesk](PROJECTS.md) | Managed cloud connector accounts with scope probes and rotation |

## System map

```mermaid
flowchart LR
  G[GitHub Actions] --> B[Build monitor]
  B --> P[AI projects]
  F[Fielddesk queue] --> P
  T[Text input] --> P
  K[Handbook] --> S[Agent studio and chat]
  S --> X[Pipelines and experiments]
  S --> U[Published version]
  U --> C1[Scoped clients]
  C1 --> P
  C1 --> T1[Receipts and app traces]
  O[OTLP and SDK spans] --> T1
  X --> P
  P --> M[Hosted Gemini]
  M --> V[Independent checks]
  V --> J[Optional model judge]
  V --> R[Run history]
  J --> R
  R --> H[Human review]
  H --> D[Local result and read-back]
  D --> F
  W[Signed source events] --> I[Enquiry ledger]
  N[n8n lab] --> C[CRM sandbox]
  C --> Q[Independent observation]
  I --> Q
  Q --> A[Incidents and playbooks]
  B --> L[LangGraph investigations]
  Q --> L
```

The private console, chat, experiments, pipelines and scoped client requests share [task preparation and execution](../apps/projects/execution.py). Each completed attempt becomes one project run. [Agent lab](AGENT_LAB.md) runs its own bounded LangGraph investigation. [Flow builder](PLAYBOOKS.md) evaluates incident playbooks. Imported diagrams stay read-only. A real n8n engine executes the bundled manual and lab workflows.

### Where the state lives

| Boundary | Modules | Durable evidence |
| --- | --- | --- |
| Authoring | [Registry](../apps/projects/registry.py), [templates](../apps/projects/templates.py), [retrieval](../apps/projects/knowledge.py) | Agent revisions, source texts, passage IDs and the published pointer |
| Execution | [Contracts](../apps/projects/contracts.py), [runtime](../apps/projects/runtime.py), [chat](../apps/projects/dialogues.py), [pipelines](../apps/projects/pipelines.py) | Project runs, exchange history, completed steps, decisions and checks |
| Evaluation | [Experiments](../apps/projects/experiments.py), [release criteria](../apps/projects/quality.py), [publication](../apps/projects/releases.py) | Frozen examples, cell results, limits, target and previous version |
| Clients | [Grant checks](../apps/gateway/access.py), [requests](../apps/gateway/views.py), [OTLP](../apps/gateway/otlp.py) | Key fingerprints, per-client request IDs, read and replay counters, selected timing metadata |
| Handoffs | [Fielddesk](../apps/projects/fielddesk.py), [standalone client](../examples/fielddesk/desk.py) | Separate input and return files that can be read without the web server |

## Architectural decisions

1. Keep Django, DRF and React with TypeScript. Transactions, role checks and evidence live in one application. Extract a service only when its scaling or trust boundary demands it. The local Fielddesk example is an independent standard-library program.
2. Use hosted Gemini explicitly. Keep credentials server-side, separate the owner profile from the open lab and never run local inference. Project inputs require inspection. Existing Agent lab uses a smaller redacted planning context.
3. Bind source identity, input digest, instructions, model, result and stage measurements together. Retain a distinction between a failed provider request, failed business check and human rejection.
4. Treat model output as a proposal. Ordinary code owns arithmetic, membership, permissions and destination verification. Require an explicit operator action before any supported handoff.
5. Use SQLite for a single-user local profile. Use PostgreSQL for team workloads and concurrency tests. Keep Redis and Celery for delayed work. The browser receives stage updates during a run. Durable event replay across worker loss remains a separate milestone. Avoid storing business state exclusively in the broker.
6. Preserve connection status truthfully. A provider logo means nothing without a successful, scoped probe. Display the last successful read, timestamp, scope and failure category.

## Longer-term delivery targets and exit tests

These are engineering targets. Some require persistence or deployment features beyond the current MVP. See [release evidence](RELEASE.md) for tests that have run.

| Increment | Implementation | Exit test |
| --- | --- | --- |
| 1 · Connected examples | Current AI Projects and standalone queue | Run all three, open traces, catch the deliberately incorrect invoice, confirm two read-backs |
| 2 · Reusable builds | Immutable prompt and agent revisions, tool schemas, dataset editor, SDK endpoint | Same revision and input produce comparable records across browser and client |
| 3 · Observability | Durable spans, status transitions, SSE, budgets, export, replay controls | Disconnect mid-run, reconnect and recover every span without a second model charge |
| 4 · Evaluations | Experiment matrices, rubric versions, CI thresholds, reviewer queue | Correctly reject a cheaper candidate that introduced a critical error |
| 5 · Knowledge and tools | Document provenance, ACL-aware retrieval, MCP adapters, scoped actions | Denied evidence stays unavailable through search, trace and export |
| 6 · Operations | Signed automation callbacks, retry ledger, connector probes, remediation approvals | Demonstrate timeout after save with one destination record and no duplicate |
| 7 · Distribution | Compose smoke tests, Helm values, backups, hosted deployment guide and benchmark | Restore a test workspace, verify isolation and publish reproducible performance figures |

## Portfolio demonstration

Open a real failed build and show which evidence went to Google. Use a shipping ticket twice and compare the responses. End on the bad invoice and show why a high judge score cannot authorize it. Return the good invoice to Fielddesk and open the result in that separate program. This sequence demonstrates a real failure mode, the engineering control and the independent result in one short session.

Track verified handoffs per eligible request, false acceptance on a held-out set, median time to a supported decision and estimated cost per accepted outcome. Always report dataset size, period, model and exclusions. A successful demonstration establishes connectivity and control flow. It cannot establish general model accuracy.
