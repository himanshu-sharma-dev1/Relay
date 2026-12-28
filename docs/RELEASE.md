# Engineering preview 0.1

[Runbook](RUNBOOK.md) · [Roadmap](IMPLEMENTATION_PLAN.md)

## What was exercised

[Flow builder](PLAYBOOKS.md) supports versioned local incident flows, bounded dry runs, read-only n8n and Langflow diagrams and approval of a single case. The browser test inspects the resulting board and exported CSV. External file import never runs an external workflow.

- The deterministic verifier matched all 15 synthetic expectations. A timeout after a successful save produced a verified outcome. A disconnected provider stayed unknown.
- PostgreSQL tests cover signed intake, conflict quarantine, read pagination, workspace isolation, CSRF, authentication, stale evidence, expiry, concurrent approvals, worker lease recovery and model response validation.
- A local n8n workflow received a synthetic enquiry, wrote it to a standalone HTTP simulator and returned the job ID. Celery Beat scheduled an independent read through Redis. The worker persisted the verified result in PostgreSQL. A second enquiry was tested through the direct adapter path.
- Chrome exercised the operator console, scenario changes, persisted report, approval, refresh, filtering, mobile layout and reset. The suite checks both desktop and a 390-pixel mobile viewport.
- On an Apple M1 using the local SQLite demo and Gunicorn, a sample of 100 sequential warmed inbox reads returned 15 synthetic rows per request. Median latency was 5.19 ms and p95 was 9.86 ms. The sample excludes startup, model calls, real CRM traffic and concurrent users. Reproduce it with the benchmark command in the runbook.

## Known limits

The model adapter was exercised with controlled responses. Live model quality and spend have not been measured. The fallback is available without an account. The CRM used in integration testing is a simulator. Vendor authentication, real deliveries, live external recovery and deployment on customer infrastructure are separate work. The demo reviewer is a simulated persona, not a second authenticated person.

The Compose file was parsed locally, but the development Mac had no Docker engine. The running integration used native processes. The current release does not provide a public hosted service. The design documents include future items such as multi-client administration, additional providers, dashboards for long-term metrics, automated retention and external production write approvals.

## Acceptance still requiring people

Have two independent operators compare diagnosis time against their current process using redacted or synthetic examples. Observe whether the next check is clear and whether the AI suggestion changes a decision. Record disagreements and false alerts before making claims about customer benefit. Do not equate a verified synthetic recovery with revenue.
