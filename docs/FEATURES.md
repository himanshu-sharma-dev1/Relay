# Product scope and features

> This document describes the original automation foundation. See [Relay One](RELAY_ONE.md) for the current AI engineering direction and [AI Projects](PROJECTS.md) for runnable examples.

> Design reference. See the [release notes](RELEASE.md) for implemented behavior and the [runbook](RUNBOOK.md) for commands.

[Home](../README.md) · [Console](OPERATOR_CONSOLE.md) · [Delivery plan](IMPLEMENTATION_PLAN.md)

## The customer and the promise

An automation consultant maintains enquiry workflows for service companies. A branch manager says three requests never reached the sales queue. The consultant has run logs, a spreadsheet and a CRM. Today someone has to compare them manually. Relay should give each enquiry an outcome, a reason and an accountable next step.

The first deployment covers one business, one source form, one n8n workflow and one CRM sandbox. The unit of work is **an enquiry**, not a contact. A returning customer can legitimately request two repairs. Email alone must never collapse them into one job.

## What to validate before expanding

- Ask two implementers for a redacted example where execution logs did not explain a missed handoff. What did they compare, how long did it take and who could authorize the fix?
- Give each person the same synthetic mismatch with and without Relay. Record diagnosis time, wrong actions and any evidence they still needed outside the console.
- Ask whether a one-time audit, an installed monitor or ongoing support would be useful. Capture objections about access, price and setup effort.
- If checking the native automation history resolves every example, stop expanding the console. Keep the fixtures and integration as a reusable audit kit.

## Version 0.1 — prove the outcome

| Area | User action | Completion condition |
| --- | --- | --- |
| Connection setup | Operator checks form, n8n and CRM connections | Last successful read, scope and freshness are visible. A revoked connection says unavailable |
| Source ledger | Operator finds an original submission independently of the workflow | A dropped webhook still leaves a visible expected outcome |
| Event timeline | Support follows one enquiry across attempts | Source time, arrival time, correlation ID, adapter and redacted evidence stay linked |
| Verification | Manager checks if the right branch owns the job | One distinct matching job with correct required fields and owner is verified |
| Exceptions | Consultant filters missing, duplicate, misrouted and unknown results | Each item has an owner, reason, age and next permitted action |
| Replay | Reviewer repeats the same scenario from a clean seed | Same inputs and clock yield the same decision without external writes |

## Version 0.2 — explain and recover

| Area | Behavior | Guardrail |
| --- | --- | --- |
| Investigation | Collect source event, workflow attempts, destination records and rule revision | Every factual claim cites an evidence ID. Unavailable evidence stays explicit |
| Recovery preview | Show the target, proposed field changes, possible side effects and alternative of taking no action | Never offer an automatic merge, delete or speculative create |
| Approval | A reviewer sees the exact plan, expected revision and expiry | Changing a field invalidates the approval. AI cannot approve |
| Execution | An isolated worker rechecks state, submits an approved sandbox action and verifies by reading back | A timeout triggers reconciliation. A successful HTTP response alone cannot close the incident |
| Reporting | Export a redacted incident report for the client | Distinguish verified recoveries, pending investigations and unresolved cases |
| Evaluation | Compare a rule-only summary with an AI explanation | Review evidence quality, unsupported claims, time, cost and operator usefulness |

## Business rules for the first account

The demo expects a job with the same external enquiry ID and branch plus an assigned owner within five minutes. These are configurable example values. The source is authoritative for the ID and requested branch. The CRM is authoritative for job existence and assignment. The automation engine supplies attempt evidence.

| Situation | Operator sees | Next action |
| --- | --- | --- |
| Correct job, request timed out | Verified, transport warning | Preserve evidence and suppress another create |
| No record before deadline | Pending | Schedule another read |
| Complete, fresh lookup finds no job after deadline | Missing | Recheck and prepare a sandbox creation plan if supported |
| Two jobs for one external ID | Duplicate | Compare records and assign a human reviewer |
| Existing job has the wrong branch or no owner | Mismatch | Propose a precise field update |
| Incomplete lookup or no trustworthy correlation key | Unknown | Restore visibility or request manual matching |
| New booking from an existing customer | Separate enquiry | Keep both records and evaluate independently |

## Expansion options

Prioritize by repeated customer requests. Each addition needs a sample incident, an authoritative data source and an acceptance test.

1. **Additional connectors.** Make, Zapier, HubSpot, Google Calendar and approved messaging providers. Declare separately whether an adapter can read, search, write, retry and verify.
2. **Workflow map.** Visualize the existing handoffs, branch conditions and failure counts. A visual builder would require separate evidence of demand.
3. **Scheduling.** Verify time zones, conflicts, cancellation propagation, rescheduling and reminder suppression. Separate a tentative hold from a confirmed appointment.
4. **Conversation intake.** Extract structured fields from permitted email, WhatsApp or web chat. Ask for missing details, retain source spans and route ambiguous instructions to staff.
5. **Agency operations.** Isolated client workspaces, scoped roles, per-client retention, incident digests, service targets and cost reports. Verify tenant isolation before onboarding another client.
6. **Controlled automation.** Allow narrow, reversible policies only after collecting reviewed examples. Keep audit trails and an immediate disable switch.
7. **Additional industries.** Reuse the outcome model for synthetic outpatient follow-ups or invoice reconciliation. Keep clinical and financial authorization inside the responsible system.

## What the first release excludes

No live customer messages, production CRM writes, general workflow editor, billing, autonomous corrections, model training or city-scale infrastructure. A customer installation requires a separate access review, data retention agreement, tested restore and explicit approval of enabled actions.

## Measures of usefulness

Report the number of eligible enquiries, known outcomes, unknown outcomes, incorrect alerts, verified recoveries and median time to a correct decision. Show the period and denominator. One incident can involve several attempts. Never count attempts as lost customers or claim recovered revenue from a simulated run.
