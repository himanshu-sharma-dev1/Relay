# Operate · integration, recovery and control

[Product direction](RELAY_ONE.md) · [Evaluation](EVALUATE.md) · [Runbook](RUNBOOK.md)

## What connects today

| System | Proof of connection | Limits |
| --- | --- | --- |
| GitHub Actions | Sync an allowlisted repository, read jobs and compare the attempt with the GitHub record | Read-only. DevOps Copilot receives normalized metadata |
| Fielddesk | Deposit a text request, approve a checked local draft, inspect the result through the independent CLI | Single-user local exchange. No email or payments |
| Gemini | Hosted generation, optional scoring call and saved usage when reported | Explicit credential and daily reservations. Provider availability varies |
| Published agent API | [Python or Node.js](DEVELOPER.md) can invoke a pinned version and compare the saved receipt. The MCP stdio bridge exposes status, invocation and read-back. | Scopes belong to one local key. Publication changes can pause or reactivate access. |
| Application telemetry | Send metadata through the SDK, LangChain callback or standard OpenTelemetry HTTP exporter and inspect the trace tree | No automatic instrumentation. Keep sensitive data out of labels. |
| Local n8n | Run the [manual agent workflow](../examples/n8n-agent.json) and compare its receipt. Use the separate [webhook lab](../examples/n8n.json) to test a simulated CRM handoff. | Both require a running n8n engine. Importing a diagram into Flow builder only displays structure. |
| CRM | The lab provides a simulator. The [adapter guide](PLUGINS.md) documents live reader setup and probes | A CRM is a customer relationship management system. A listed vendor needs a configured account and a successful scoped read |
| Zapier or Make | An external automation can use a signing bridge that posts the existing event contract | No connected account, native OAuth application or tested hosted Zap is supplied |

Run `python3 scripts/lab.py --install` for a dedicated n8n sandbox. Use `python3 scripts/lab.py` on later starts. Stop a plain preview using port 8765 before starting that lab. The private AI workspace can run alongside the lab on 1654. The two databases and logins are isolated.

## Operator decisions

The [private home screen](WORKSPACE.md) links to waiting pipeline steps and open Fielddesk requests. Receipt verification, model quality and customer delivery are distinct observations.

- A blocked or failed model run stays in Trace explorer. Rate the answer, inspect failed stages and compare an alternate version. A rating cannot release an answer.
- A pipeline pause waits for the owner's decision on the selected output. Approve or reject that step. Continuing a chain can incur new model charges. A completed chain has no external effect.
- A client receipt read describes a lookup by an authorized caller. A replay is a repeat invocation of the same input under the same key and ID. Neither counter demonstrates that a downstream CRM changed.
- A Fielddesk receipt is compared with the input and stored run. The independent CLI can inspect the result even while Relay is stopped. An inconsistent file needs investigation.

## Integrating another automation

The integration contract is independent of a particular automation vendor. The source generates a stable enquiry ID. Every distinct event has an event ID. The signing service serializes once, signs the exact bytes and sends them to `/api/v1/events/<source>`. Use [the submit client](../scripts/submit.py) and the [environment guide](RUNBOOK.md) as references.

1. Enroll a service workspace, configure its source key and choose a read-only destination adapter. Keep signing material in a protected server-side connection. A hosted automation needs a reachable HTTPS endpoint. It cannot call the Mac's loopback address directly.
2. Capture an independent source expectation before the automation runs. Record success or timeout as a subsequent attempt for the same enquiry. Do not change the original submission timestamp or branch.
3. Relay verifies timestamp and signature before accepting evidence. New events return 201. Identical deliveries return 200. Conflicting evidence returns 409 and is quarantined. Do not retry malformed or unauthorized input as if it were a transient failure.
4. Verify the destination separately. One matching record with the expected fields can establish success. An incomplete read remains unknown. Absence needs a complete fresh read after the deadline. See the [verdict contract](VERIFICATION.md).
5. Exercise positive, negative, duplicate and timeout-after-save controls. Save sanitized receipts and read-back references. Mark the integration live only after these tests pass against the intended account.

## Local handoff monitoring

The personal launcher checks recent Fielddesk files at startup. New submissions, completed model attempts and reviewed returns trigger a check. Use **Sync Fielddesk** from Fielddesk, Control room or Connections after the standalone client changes a file or a deadline passes. Monitoring refreshes the database view. The private launcher has no background file watcher.

A request becomes `FD-<id>` in the local inbox. Its branch is the task type. Relay records the original content fingerprint and file modification time on first import. Model runs are processing attempts. A checked draft with matching project, run ID and exact saved output must be present on disk for a verified outcome. The run’s local actor is recorded with it. This confirms a local draft, never a customer delivery.

| Evidence | Result |
| --- | --- |
| Complete read without a return, age under five minutes | Pending |
| Complete read without a return, age at least five minutes | Missing. A deliberately held invoice can be both correctly blocked and overdue for review. |
| Request changed, unavailable or receipt conflicts | Unknown. Inspect the files. Copy edited text to a fresh request ID. |
| Exact reviewed draft matches the original request and a passing run | Verified. An earlier open incident closes. |

On first use in an empty personal workspace, Relay adds **Review overdue Fielddesk returns**. It assigns missing returns to the local operator at high priority with a 60-minute response target. Existing rules take precedence. Use Routing rules to pause this rule. **Flow builder** can preview tagging a missing return for review. Saving a flow and applying a change are separate actions.

The UI reads up to 100 recent request files. Sync also checks the 100 newest previously monitored IDs for missing files. An unchanged sync does not duplicate attempts or verdict history. **Activity log** can filter operations, runs, experiments, pipelines and key changes. **Team access** shows client permissions, per-key record counts and scoped links to their activity. A revoked key keeps its history.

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
