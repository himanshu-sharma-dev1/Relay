# Relay engineering preview

[Runbook](RUNBOOK.md) · [Roadmap](IMPLEMENTATION_PLAN.md)

## Connected AI workspace

Agent studio supports reusable instructions, optional read tools, previous-answer context and local publication with rollback. Knowledge base indexes uploaded plain text for lexical search. The controlled browser checks upload, retrieval, generation and revision switching.

The private launcher serves port 1654. The lab stays on port 8765, and port 8767 remains available for a separate team deployment. First launch can run without GitHub.

The [project walkthrough](PROJECTS.md) covers the private profile. A local smoke run used hosted Gemini on one failed GitHub Actions job set, two synthetic support requests and two invoice texts. A sixth run varied the shipping instruction. Generation and optional scoring made 12 calls in total. The provider reported 1,898 input tokens and 560 output tokens across those calls. The standard-rate estimate was $0.0019694, excluding setup validation and other agent activity. See [cost assumptions](OBSERVE.md). This sample demonstrates the integration and does not estimate population accuracy or actual billing.

The independent parser rejected an invoice with a $275 printed total against $215 subtotal and $10 tax even though the extraction judge gave it 5/5. Two support drafts and one correctly balanced invoice were returned to the standalone client and read back. No external customer was contacted. Browser coverage uses synthetic data and controlled provider responses in CI.

## What was exercised

[Flow builder](PLAYBOOKS.md) supports versioned local incident flows, bounded dry runs, read-only n8n and Langflow diagrams and approval of a single case. The browser test inspects the resulting board and exported CSV. External file import never runs an external workflow.

- The deterministic verifier matched all 15 synthetic expectations. A timeout after a successful save produced a verified outcome. A disconnected provider stayed unknown.
- PostgreSQL tests cover signed intake, conflict quarantine, read pagination, workspace isolation, CSRF, authentication, stale evidence, expiry, concurrent approvals, worker lease recovery and model response validation.
- A local n8n workflow received a synthetic enquiry, wrote it to a standalone HTTP simulator and returned the job ID. Celery Beat scheduled an independent read through Redis. The worker persisted the verified result in PostgreSQL. A second enquiry was tested through the direct adapter path.
- Chrome exercised the operator console, scenario changes, persisted report, approval, refresh, filtering, mobile layout and reset. The suite checks both desktop and a 390-pixel mobile viewport.
- On an Apple M1 using the local SQLite demo and Gunicorn, a sample of 100 sequential warmed inbox reads returned 15 synthetic rows per request. Median latency was 5.19 ms and p95 was 9.86 ms. The sample excludes startup, model calls, real CRM traffic and concurrent users. Reproduce it with the benchmark command in the runbook.

## Known limits

Automated provider tests use controlled responses. A held-out quality benchmark and billing reconciliation remain open. The fallback is available without an account. The CRM used in integration testing is a simulator. Vendor authentication, real deliveries, live external recovery and deployment on customer infrastructure are separate work. The demo reviewer is a simulated persona, not a second authenticated person.

The Compose file was parsed locally, but the development Mac had no Docker engine. The running integration used native processes. The current release does not provide a public hosted service. The design documents include future items such as multi-client administration, additional providers, dashboards for long-term metrics, automated retention and external production write approvals.

## Acceptance still requiring people

Have two independent operators compare diagnosis time against their current process using redacted or synthetic examples. Observe whether the next check is clear and whether the AI suggestion changes a decision. Record disagreements and false alerts before making claims about customer benefit. Do not equate a verified synthetic recovery with revenue.
