# System architecture

> This document describes the original automation foundation. See [Relay One](RELAY_ONE.md) for the current AI engineering direction and [AI Projects](PROJECTS.md) for runnable examples.

> Design reference. See the [release notes](RELEASE.md) for implemented behavior and the [runbook](RUNBOOK.md) for commands.

[Home](../README.md) · [Stack decisions](TECH_STACK.md) · [Verification rules](VERIFICATION.md)

**Design target.** A modular Django application with a web process, background worker and scheduler. A deployment can run on one host. Domain boundaries follow responsibility and data ownership. The first milestone requires no separate inference service.

## System context

```mermaid
flowchart LR
    S[Source form and ledger] -->|Submission| N[n8n workflow]
    N -->|Create job| C[CRM sandbox]
    S -->|Independent expected record| D[Django ingestion]
    N -->|Attempt events| D
    U[React console] -->|Session and CSRF| A[Django REST API]
    D --> P[(PostgreSQL)]
    A --> P
    B[Celery Beat] --> Q[Redis broker]
    Q --> W[Celery workers]
    W -->|Claim due work and save results| P
    W -->|Scoped read| C
    W -->|Redacted evidence| L[AI provider]
    W -->|Approved sandbox mutation| C
```

The source must be independently enumerable, or it must write a durable expectation before it calls n8n. If Relay sees only n8n callbacks, it cannot detect a submission that never triggered n8n. Track the source cursor, last complete scan and coverage window. Display incomplete coverage explicitly.

## Proposed repository layout

```text
manage.py
config/                   settings, root URLs, Celery and web entrypoints
apps/
  workspaces/             membership, role and connection scope
  connectors/             provider configuration and typed adapters
  ingestion/              event envelopes, source cursors and deduplication
  verification/           expectations, matching rules and decisions
  evidence/               immutable observations and permitted projections
  incidents/              ownership, triage, transitions and comments
  investigations/         read-only tools, reports and evaluations
  recovery/               plans, approval, execution and read-back
  audit/                  append-only operational history
frontend/src/
  features/               inbox, timeline, evidence, investigation, recovery
  shared/                 API client, controls, accessibility and tokens
platform/                 containers, proxy and monitoring as needed
tests/                    contracts, integration, golden cases, evals and smoke
examples/                 synthetic, reproducible scenarios
docs/                     product and engineering decisions
```

Create each directory with its first working code. Within an app use models, migrations, services, selectors, serializers, views, URLs, tasks and tests only where needed. A view validates and delegates. A task converts a durable work ID into a service call. Neither owns transition logic. Keep related rules together instead of forwarding through empty layers.

## Data ownership and invariants

| Owner | Main record | Invariant |
| --- | --- | --- |
| Workspaces | Membership | Derive workspace access from the authenticated actor. Never trust a supplied workspace ID alone |
| Connectors | Connection and capability revision | References a secret outside the application tables. Declares lookup completeness, write support and idempotency |
| Ingestion | Source submission and delivery | Unique delivery per workspace, source and event ID. A repeated ID with different content is quarantined |
| Verification | Expectation and decision revision | One expectation per workspace, source, enquiry and rule revision. Preserve earlier decisions when new evidence arrives |
| Evidence | Observation | Source, observation time, retrieval time, adapter version and payload reference remain linked. Redact projections by role |
| Incidents | Incident and transition | One active case per expectation and discrepancy type. Use an expected version for concurrent changes |
| Investigations | Report and tool invocation | Store model, prompt and tool versions, cited observation IDs, cost and validation result |
| Recovery | Plan, approval and attempt | Approval binds exact plan, resource version, workspace and expiry. One effective submission per approved operation key |
| Audit | Actor event | Record who did what, when, why and against which revision. Restrict updates and deletion |

Use UTC instants, explicit source clocks and stable external IDs. Store a business enquiry separately from delivery attempts. Index due work by status and next attempt time, inbox entries by workspace and status, and destination observations by connection and external ID.

## One enquiry through the system

1. **Capture.** Authenticate the source, validate its versioned envelope and size, check replay protection and record the delivery. Save the expectation and pending work in the same transaction. Acknowledge only after commit.
2. **Dispatch.** A periodic worker finds due work, obtains a short lease and enqueues its ID. An optional post-commit signal reduces latency. A missed signal is harmless because the database remains authoritative.
3. **Observe.** Read the destination using a scoped adapter outside the transaction. Fetch all relevant pages. Record whether the read was complete and fresh. On timeout, preserve the last known observation and record the gap.
4. **Decide.** Apply the pinned rule to the source and destination snapshot. Append the decision, update the incident and enqueue notifications in one transaction. Ignore a late worker result if a newer revision superseded its input.
5. **Investigate.** Retrieve only the permitted evidence. A model can summarize facts and suggest a check. Validate citations against this case. A provider outage leaves the deterministic result available.
6. **Recover.** Generate a field-level preview. Require operator approval and re-read the destination before any write. If it has changed, expire the plan. If the provider cannot support safe recovery, give manual instructions.
7. **Verify again.** Read the resulting resource independently. Record a verified resolution only when the current rule passes. Preserve the original failure and every attempt.

### Ambiguous external write

```mermaid
sequenceDiagram
    participant O as Operator
    participant R as Recovery worker
    participant C as CRM sandbox
    participant V as Verifier
    O->>R: Approve revision 3
    R->>C: Check current state
    C-->>R: Unchanged
    R->>C: Submit operation with stable key
    C--xR: Response lost
    R->>V: Mark outcome unknown
    V->>C: Read by external enquiry ID
    alt One correct record
        V-->>O: Verified without another create
    else Ambiguous or incomplete read
        V-->>O: Block write and request review
    end
```

A database lock cannot guarantee exactly-once behavior in an external service. Reuse a provider-supported idempotency key across retries. Without a reliable key or an authoritative lookup, do not automatically retry a possibly committed write. Keep a bounded retry budget, backoff with jitter and a visible manual queue.

## API surface

All routes below are proposed. Use stable pagination, UTC timestamps and structured error codes. Background operations return a job ID and status URL.

| Operation | Contract |
| --- | --- |
| POST /api/v1/events/{connection} | Verify signature and timestamp, deduplicate and acknowledge. Return the original delivery ID for an identical repeat |
| GET /api/v1/outcomes | Filter by status, time, branch and source. Include coverage and decision time |
| GET /api/v1/incidents/{id} | Return scoped timeline, current version, allowed actions and redacted evidence |
| POST /api/v1/incidents/{id}/investigations | Enforce access and a spend limit. Return 202 for queued work |
| POST /api/v1/incidents/{id}/plans | Preview the exact target, changes, preconditions and expiry. No external mutation |
| POST /api/v1/plans/{id}/approve | Require reviewer role, current revision and idempotency key. Return 409 for stale plans |
| GET /api/v1/jobs/{id} | Return queued, running, awaiting verification, completed or needs review |
| POST /api/v1/demo/runs | Seed an isolated synthetic run. Disable outside the demo deployment |

## Permissions and privacy

A viewer may see scoped redacted outcomes. An operator may investigate and propose. A reviewer may approve eligible sandbox plans. An administrator manages memberships and connector configuration. Keep role checks inside domain operations and test them through both HTTP and worker paths. A reviewer cannot approve their own plan in shared deployments. In a public demo, use separate synthetic personas and isolated data.

Verify webhook authenticity using provider-supported signatures. Store the minimum necessary evidence, avoid recording credentials or unredacted message bodies in logs, and expire raw snapshots under a documented policy. Treat user and CRM text as untrusted data. Model instructions cannot grant access. Public demos have no real outbound delivery credentials.

## Operations and rollback

Monitor intake lag, last complete source scan, oldest due work, expired leases, provider response times, unknown outcomes, rejected approvals and verification delay. Every log includes a correlation ID and workspace reference. An incident runbook starts by disabling writes, preserving evidence, checking source coverage and reconciling ambiguous attempts. Resume actions only after the operator sees a fresh read.

Deploy backwards-compatible migrations before workers that require them. Keep a read-only switch and a separate AI disable switch. Test recovery from a stopped broker, duplicate dispatch and a worker crash after the remote write. A rollback must preserve the ledger and pending reviews.
