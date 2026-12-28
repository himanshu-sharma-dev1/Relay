# Operate · integration, recovery and control

[Product direction](RELAY_ONE.md) · [Evaluation](EVALUATE.md) · [Runbook](RUNBOOK.md)

## What connects today

| System | Proof of connection | Limits |
| --- | --- | --- |
| GitHub Actions | Sync an allowlisted repository, read jobs and compare the attempt with the GitHub record | Read-only. DevOps Copilot receives normalized metadata |
| Fielddesk | Deposit a text request, approve a checked local draft, inspect the result through the independent CLI | Single-user local exchange. No email or payments |
| Gemini | Hosted generation, optional scoring call and saved usage when reported | Explicit credential and daily reservations. Provider availability varies |
| n8n | Execute the bundled workflow through the loopback webhook, then read the CRM simulator independently | One included workflow. Importing a diagram only displays structure |
| CRM | The lab provides a simulator. The [adapter guide](PLUGINS.md) documents live reader setup and probes | A CRM is a customer relationship management system. A listed vendor needs a configured account and a successful scoped read |
| Zapier or Make | An external automation can use a signing bridge that posts the existing event contract | No connected account, native OAuth application or tested hosted Zap is supplied |

Run `python3 scripts/lab.py --install` for a dedicated n8n sandbox. Use `python3 scripts/lab.py` on later starts. Stop a plain preview using port 8765 before starting that lab. The private AI workspace can run alongside the lab on 8767. The two databases and logins are isolated.

## Integrating another automation

The integration contract is independent of a particular automation vendor. The source generates a stable enquiry ID. Every distinct event has an event ID. The signing service serializes once, signs the exact bytes and sends them to `/api/v1/events/<source>`. Use [the submit client](../scripts/submit.py) and the [environment guide](RUNBOOK.md) as references.

1. Enroll a service workspace, configure its source key and choose a read-only destination adapter. Keep signing material in a protected server-side connection. A hosted automation needs a reachable HTTPS endpoint. It cannot call the Mac's loopback address directly.
2. Capture an independent source expectation before the automation runs. Record success or timeout as a subsequent attempt for the same enquiry. Do not change the original submission timestamp or branch.
3. Relay verifies timestamp and signature before accepting evidence. New events return 201. Identical deliveries return 200. Conflicting evidence returns 409 and is quarantined. Do not retry malformed or unauthorized input as if it were a transient failure.
4. Verify the destination separately. One matching record with the expected fields can establish success. An incomplete read remains unknown. Absence needs a complete fresh read after the deadline. See the [verdict contract](VERIFICATION.md).
5. Exercise positive, negative, duplicate and timeout-after-save controls. Save sanitized receipts and read-back references. Mark the integration live only after these tests pass against the intended account.

## Current recovery paths

- An incident playbook can modify internal triage state only after an approved, time-limited preview. See [operations](OPERATIONS.md) and [playbooks](PLAYBOOKS.md).
- The lab's owner correction is constrained to a supported sandbox with a separate revision check and destination read. A model cannot approve it.
- A Fielddesk result requires matching input, passing deterministic checks, a review action and exclusive creation. A later attempt with different output receives a conflict. A malformed input requires a new request.
- An AI project failure stays in run history. A human may change the instructions and run it again. Generating another answer can incur another charge. The application never retries generation silently.

## Planned production architecture

Use a durable task record with workspace, invocation key, revision, attempt, lease, retry time, budget and status. Store a transactional outbox event alongside state changes. Enqueue only after commit. A worker claims a lease before work and stores a receipt before completing. Reclaimed tasks must reconcile external state before issuing another write.

| State | Allowed transition | Evidence |
| --- | --- | --- |
| Queued | Running, cancelled | Actor, grant and revision |
| Running | Validated, blocked, retry waiting, failed | Trace and contract results |
| Validated | Review pending, completed for read-only tasks | Exact proposed action and expected outcome |
| Review pending | Approved, rejected, expired | Reviewer, reason, target, digest and expiry |
| Approved | Executing, stale | Fresh permission and version check |
| Executing | Verified, uncertain, failed | Provider receipt and independent read |
| Uncertain | Verified, review pending | Reconciliation evidence. No blind second create |

### Planned diagnostics and safeguards

- Track source lag, last verified probe, oldest queued job, worker heartbeat, exhausted retries, uncertain writes and daily budget utilization. Alert with a case reference and bounded context.
- Group repeated failures by workflow revision, provider, operation and failure class. Preserve individual evidence. Use maintenance windows and acknowledgement deadlines.
- Maintain scoped credentials, rotation history and revocation. Recheck membership before execution, export and approval. Separate requester and reviewer for sensitive changes.
- Export workspace-safe metrics with bounded labels. Keep enquiry IDs, prompts and provider payloads out of metrics. Test restore, data retention, deletion, tenant isolation and audit exports before onboarding shared customers.

## Acceptance drill

Demonstrate one successful delivery, one dropped trigger, one timeout after save and one incorrect invoice. The operator must explain what was observed, what is still unknown, why a retry is safe or unsafe and how the result was verified. A dashboard count alone is insufficient evidence.
