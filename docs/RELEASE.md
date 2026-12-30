# Relay engineering preview

[Runbook](RUNBOOK.md) · [Six-phase roadmap](NEXT_MVP.md) · [Original plan](IMPLEMENTATION_PLAN.md)

## v0.4.0 · Data checks for your own apps

[Get the runnable source](https://github.com/himanshu-sharma-dev1/Relay/releases/tag/v0.4.0) · [Connect an application](CONNECT_APP.md) · [Invoice regression study](hackathon/invoice-review.md)

- [Watch seven cases](demos/README.md) or start with the [90-second preview](demos/Relay-Preview.mp4). The full cut has 49 chapters, visible captions, an offline player and downloadable SRT and WebVTT files.
- Check a [Shopify product or public Hub listing](CATALOG_CHECKS.md). The two captured corrections can be replayed locally. A fresh public read and a new Gemini proposal are separate private-workspace actions. Neither writes to the service.
- Preview an answer without keys. Register an app with a check or trace key in one step. Python, Node.js, cURL and local n8n use the same loopback listener. Read the state before allowing a write.
- Inspect the last 50 decisions, reopen an older result, export a field-level verdict and follow its source trace. A caller can report a single read-back after the source matches. The check API omits submitted field values from the database. The client controls its own side effects.
- The separate Python booking example demonstrates a held proposal, a corrected record and a destination mismatch in SQLite. Three existing example readers still check approved returns independently.
- Invoice verification counts duplicate labels, parses Windows line endings and detects conflicting currency markers. Pending drafts are checked against their current source before collection. Previous receipts remain available.
- [The offline HTML challenge](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Invoice-Challenge.html) shows all 20 cases. The before and after numbers describe this fixed set only.

The private and Practice launchers apply migration `gateway.0006_data_checks`. If you run Django manually, run `python manage.py migrate` for that profile, rebuild the frontend, collect static files and restart the app. No additional service is required. The captured video and provider evidence describe their original versions.

## v0.3.0-showcase · Guided rehearsal

[Run the source release](https://github.com/himanshu-sharma-dev1/Relay/releases/tag/v0.3.0-showcase) or [follow the walkthrough](demos/README.md). The new launcher mode `--rehearse` has separate ports, cookies and temporary stores. The persistent Practice profile still uses `--open`. Opening a guide performs no model or workflow action.

The four walkthroughs cover the independent Node invoice ledger, Python support and build clients, and an additional Python SDK and n8n integration. The latter checks a saved Relay response. The ledger, support outbox and build archive additionally check records at their destinations. [Recorded examples](demos/README.md#4--connect-parcel-desk) keep hosted results separate from the scripted browser exercise. Scores vary and a provider error can leave the judge unavailable.

The [video](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.3.0-showcase/Relay-Showcase.mp4) contains 37 chapters. The [offline player](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.3.0-showcase/Relay-Field-Guide.zip) and [captions](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.3.0-showcase/Relay-Captions.zip) need no provider access. The older [50-second clip](hackathon/relay.mp4) and [invoice experiment](hackathon/hosted.md) remain available.

## From a client failure to a regression test

**Developer hub → Client requests** groups real request records by application, date and status. Filter judge disagreements, inspect failed rules, export summary metrics, or select up to 20 returns from one application for a reviewed test set. The [session view](OBSERVE.md#follow-one-session) connects app spans, retries and source revisions to the corresponding runs and last destination checks. [Cost & usage](OBSERVE.md#inspect-costs-by-outcome) shows which attempts contributed to the cost of a verified result.

The [downloadable SDK starters](DEVELOPER.md#download-a-starter) run outside the checkout. **Connections → Check connections** explicitly tests metadata access and local service health. A model listing cannot establish remaining generation quota. Practice skips external provider checks.

## Three apps and reviewed returns

The [practice launcher](RUNBOOK.md#practice-apps) runs three local web apps with independent stores. Support and DevOps use Python. Invoices use Node. Each reports a client trace, requests a draft and collects it only after approval. Relay reads the resulting record from the destination. A failed rule can become a single-case prompt comparison without regenerating the baseline. [Phase 6](PHASE_6_APPLICATIONS.md) lists what is scripted and what crosses a process boundary.

A desktop selection now opens beside the record list. Compact screens move to the selected detail and offer a way back. Build monitor can export a small numbered attempt for manual import. Practice uses no hosted model calls. Live generation stays in the paired workspace.

## Evaluation, workflows and record navigation

[Phase 4](PHASE_4_EVALUATION.md) adds trace scorecards, blind pairs, human agreement, failure-led prompt proposals and separate validation and final comparisons. The final decision includes the effect on pinned clients. Rollback is an explicit, recorded operation.

[Phase 5](PHASE_5_AUTOMATION.md) adds an AI workflow mode to Flow builder. The private editor and incident editor keep separate graphs and permissions. Webhooks and schedules queue work. Model input inspection, timed approval and independent readback remain explicit. A signed-in operator can approve a bounded synthetic effect only.

The private workbench keeps pickers beside the selected record on wider layouts. Long histories scroll inside the list. Small screens have a return-to-list action. Agent inputs and outputs share a row when space permits.

## Phase 1 workspace

- Private navigation opens in **Essentials**. **All tools** exposes 28 destinations. Navigation search, saved links and the mobile drawer can open less common records.
- The workspace and Trace explorer share a task filter. The backend applies it before pagination. A run can open its project result, agent version, chat, Fielddesk request, pipeline, experiment, dataset or client request where a relationship exists.
- Connections reports saved activity separately from current key permissions. Revoking a key or unpublishing an agent leaves historical evidence available. The default for new unpinned private requests is `gemini-3.5-flash-lite`. Saved versions retain their chosen model.
- The [navigation check](../frontend/navigation.e2e.mjs) uses a controlled workspace to exercise delayed loading, retry, task selection, mobile navigation, missing records and reloads without submitting a model request. The [starter check](../frontend/starter.e2e.mjs) previews sample inputs without a provider key and reopens a saved return suite.
- A local browser check opened all 28 destinations using stored evidence. A separate read-only check followed links from saved executions back to their records. This verifies browsing and recorded outcomes. A fresh provider call or a third-party write requires a separate action. For coverage limits see [Phase 1](PHASE_1_WORKSPACE.md).

## Connected AI workspace

Agent studio supports reusable instructions, optional read tools, previous-answer context and local publication with rollback. Knowledge base indexes uploaded plain text for lexical search. The controlled browser checks upload, retrieval, generation and revision switching.

The private launcher serves port 1654. The lab stays on port 8765, and port 8767 remains available for a separate team deployment. First launch can run without GitHub.

The [project walkthrough](PROJECTS.md) covers the private profile. A local smoke run used hosted Gemini on one failed GitHub Actions job set, two synthetic support requests and two invoice texts. A sixth run varied the shipping instruction. Generation and optional scoring made 12 calls in total. The provider reported 1,898 input tokens and 560 output tokens across those calls. The standard-rate estimate was $0.0019694, excluding setup validation and other agent activity. See [cost assumptions](OBSERVE.md). This sample demonstrates the integration and does not estimate population accuracy or actual billing.

The independent parser rejected an invoice with a $275 printed total against $215 subtotal and $10 tax even though the extraction judge gave it 5/5. Two support drafts and one correctly balanced invoice were returned to the standalone client and read back. No external customer was contacted. Browser coverage uses synthetic data and controlled provider responses in CI.

## Connected operations and evaluation

Use **AI workspace → Take a tour → Follow a handoff** in the [workspace guide](WORKSPACE.md) to present saved evidence. Opening a tour does not call Gemini. With a new profile, start in Fielddesk and load four fictional requests or supply your own. Each enquiry links to a specific revision of the request. A separate read checks the returned file. A missed deadline can put the case on an operator’s board even when the model gave the extraction a perfect score.

- **Approvals** brings Fielddesk decisions and pipeline steps together. An operator can inspect a held result, open the corresponding trace or inspect a saved receipt. The example below shows synthetic requests in a browser test.
- **Evaluation** can turn a source request into an editable case and score saved results against new local rules. The original experiment remains available for comparison. Rescoring reuses the captured outputs and makes no provider requests.
- **Integrations** links client access to request evidence. A manual check reports the reachability of the separate lab, local n8n and simulator. A service health check alone cannot prove a successful handoff.

![The approvals queue shows a pipeline waiting for review and an invoice with a verified receipt](images/connected-approvals.png)

**Knowledge base** links passages to matching saved agent runs. Open a citation from chat to see the original passage and inspect the trace. **Scenario studio → Capture returns** turns recorded Fielddesk verdicts into portable tests with synthetic IDs and deadline-relative ages. These two features use local evidence without additional inference.

In the earlier project preview, 157 backend tests passed on PostgreSQL. SQLite skipped the two PostgreSQL-only cases. Five browser workflows passed against PostgreSQL with controlled provider responses, including the 30-stop tour of all 28 sidebar entries and a no-key invoice example. The hosted smoke run above is separate from these repeatable checks.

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
