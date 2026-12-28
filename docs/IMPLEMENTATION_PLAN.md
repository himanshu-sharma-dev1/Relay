# Eight-week implementation plan

> This document describes the original automation foundation. See [Relay One](RELAY_ONE.md) for the current AI engineering direction and [AI Projects](PROJECTS.md) for runnable examples.

> Design reference. See the [release notes](RELEASE.md) for implemented behavior and the [runbook](RUNBOOK.md) for commands.

[Home](../README.md) · [Architecture](ARCHITECTURE.md) · [Verification cases](VERIFICATION.md)

**Budget:** one engineer, 10–12 hours per week, 88 planned hours across eight weeks. This is a time-boxed portfolio release with one sandbox integration. Vendor access, real customer onboarding and production support are outside the estimate. Start the clock with the first implementation change.

## Milestones

| Week | Budget | Demonstrable result |
| --- | ---: | --- |
| 1 | 10h | Submit a synthetic enquiry and find it after restart |
| 2 | 11h | Run the decision fixtures and explain every result |
| 3 | 12h | Trace one enquiry through n8n and a CRM sandbox |
| 4 | 11h | Diagnose a missing or misrouted record in a browser |
| 5 | 11h | Generate an investigation with verifiable citations |
| 6 | 12h | Preview, approve and verify one safe correction |
| 7 | 11h | Reproduce failures and demonstrate recovery behavior |
| 8 | 10h | Publish a reproducible case study and demo package |

## Week 1 — foundations and source truth

- **3h:** Create the Django project, split common/local/production settings, dependency locks, Compose database and configuration template. Add migrations and continuous checks.
- **4h:** Implement workspace, source submission and event receipt. Seed two workspaces. Save the original enquiry before invoking automation. Define correlation IDs and a versioned event envelope.
- **3h:** Add read-only admin views, permission and deduplication tests, and a local reset command restricted to synthetic records.

**Accept when** a clean checkout starts from documented commands, a second identical delivery creates no new submission and one workspace cannot read another. Ask two automation implementers for examples of missed handoffs. Use synthetic data if nobody can share records.

## Week 2 — deterministic verification

- **4h:** Implement the [decision table](VERIFICATION.md) as a pure function. Load the [fixtures](../examples/lead_cases.json) as parameterized tests and freeze the clock.
- **4h:** Store the expectation, decision revision, evidence and incident transition. Add a destination simulator that can delay, duplicate or omit a result.
- **3h:** Add a management command that replays the cases and prints expected versus actual results. Test late delivery, stale reads and a returning customer.

**Accept when** every case runs offline twice with identical decisions. Verify that a lost response cannot trigger a second job and an unavailable CRM cannot be mistaken for a missing job.

## Week 3 — one real integration

- **3h:** Export a sanitized n8n workflow that accepts a sample enquiry and forwards a stable external ID to a sandbox. Add setup instructions without credentials.
- **4h:** Implement one CRM adapter. Start with an authorized HubSpot test account if available. Verify its searchable external ID, pagination, scope and read-after-write behavior before enabling recovery.
- **3h:** Add Celery, Redis and one scheduler for pending checks. Persist due work in PostgreSQL and recover overdue leases on restart.
- **2h:** Disconnect the destination and restore it. Show a missed automation trigger by comparing the independent source ledger.

**Accept when** one submission can be traced from source to destination with correlation evidence. If sandbox access is blocked, use a local HTTP simulator, label the limitation and keep the real adapter as an explicit outstanding item.

## Week 4 — usable console and first client demonstration

- **3h:** Add DRF outcomes and incident detail endpoints, pagination and scoped evidence. Test redaction and permissions.
- **5h:** Build a React and TypeScript inbox, timeline and field comparison using the [console plan](OPERATOR_CONSOLE.md). Implement empty, stale, loading and denied states.
- **3h:** Record a short before-and-after demonstration. Have another person investigate an unknown result without coaching. Fix the most confusing step.

**Accept when** a reviewer can distinguish a missing lead from a missing read and explain why a retry is unsafe. Prepare a small freelance offer covering an ingestion audit, one fix and a repeatable test. Avoid claiming client savings until measured.

## Week 5 — grounded AI investigation

- **3h:** Implement read-only tools for source facts, automation attempts and destination evidence. Restrict each tool to one authorized case.
- **4h:** Add one model adapter and a validated report schema. Keep observations separate from hypotheses. Bound calls, latency and token spend. Provide a provider-off mode.
- **4h:** Add golden examples for wrong ownership, unrelated evidence, unavailable tools and misleading text. Compare with a deterministic summary.

**Accept when** every accepted factual claim links to supporting evidence, invalid references are rejected and model failure leaves the operator able to continue. Keep AI optional if it adds no measurable usefulness.

## Week 6 — controlled recovery

- **4h:** Implement one sandbox action, updating an unassigned owner. Generate an immutable preview with target, before and after values, version and expiry.
- **4h:** Enforce reviewer permissions and idempotency. Recheck state before submission. Save an audit event for approval, cancellation, dispatch and verification.
- **4h:** Test stale approval, two simultaneous approvals, timeout after commit and a worker crash. Read back the CRM before closing the case.

**Accept when** concurrent approvals produce at most one effective update in the supported sandbox. Missing keys, changed targets and ambiguous outcomes block further writes. Leave new job creation and merges manual.

## Week 7 — simulation and operational readiness

- **4h:** Add isolated run IDs and a resettable scenario picker. Simulate delayed response, missing trigger, duplicate submission, wrong branch, stale read and provider outage.
- **3h:** Add structured metrics for verification delay, queue age, error classification and model cost. Run a small reproducible load test and name the hardware.
- **4h:** Exercise worker restart and read-only mode. Test keyboard navigation, narrow layouts, session expiry and cross-workspace access.

**Accept when** a reviewer can replay the same scenario without contaminating another session. Publish actual counts, delays and failures with the fixture revision. Separate simulated throughput from external provider performance.

## Week 8 — handoff and release decision

- **3h:** Run clean installation, migrations, CI, fixture replay and browser smoke checks. Redact screenshots and inspect exported n8n configuration.
- **3h:** Prepare a local demo bundle or restricted deployment, a two-minute walkthrough and a concise operator runbook. Disable real messages and production writes.
- **2h:** Write a case study with the observed problem, design choice, failure demonstration, measured outcome and known limits. Prepare one résumé bullet using verified numbers.
- **2h:** Collect feedback from two reviewers. Compare the time to diagnose against manual inspection and decide whether to expand the integration.

**Accept when** another engineer can reproduce the demo from the README and a nontechnical reviewer can explain which enquiry needs attention. Public release requires an explicit visibility decision and review of all assets.

## Scope cuts and next decision

Cut graph editing, advanced charts, extra providers, live streaming, automated creates and hosted deployment first. Keep independent source evidence, authorization, deterministic checks and honest unknown states. If a week slips, move its acceptance test forward before starting another feature.

Continue toward agency workspaces if implementers request the same audit across different clients. Prioritize another connector only with a concrete pilot. If the strongest demand is implementation help, package the workflow and verification suite as a service. If the AI summary adds complexity without faster diagnosis, retain the evidence viewer and publish that result.
