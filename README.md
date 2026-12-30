# Relay

**Catch wrong data before an AI workflow writes it. Then check what actually arrived.** Start with your existing app or build a Gemini agent in Relay. Compare a draft with trusted fields, inspect the run and see whether the destination agrees.

[Try the starter](docs/WORKSPACE.md) · [Connect your app](docs/CONNECT_APP.md) · [See what was tested](docs/RELEASE.md) · [GitHub Actions](https://github.com/himanshu-sharma-dev1/Relay/actions)

[Six-phase MVP roadmap](docs/NEXT_MVP.md) · [Product direction](docs/RELAY_ONE.md) · [Connected walkthrough](docs/PROJECTS.md) · [Build](docs/BUILD.md) · [Observe](docs/OBSERVE.md) · [Evaluate](docs/EVALUATE.md) · [Operate](docs/OPERATE.md)

## Build with Codex · Start here

**Would you pay a $275 invoice that adds up to $225?** A hosted Gemini judge gave the extraction 5/5. Relay blocked it. Follow the corrected version into a local ledger and see which attempt earned a receipt.

[![A perfect AI score and a $50 mistake. Watch seven cases in the Relay field guide.](docs/demos/seven-cases.jpg)](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Showcase.mp4)

**[90-second preview](docs/demos/Relay-Preview.mp4)** · [Runnable release](https://github.com/himanshu-sharma-dev1/Relay/releases/tag/v0.4.0) · [Full film · 16:24](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Showcase.mp4) · [Searchable offline player](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Field-Guide.zip) · [Seven walkthroughs](docs/demos/README.md) · [Codex evidence](docs/hackathon/decisions.md)

| Choose a case | What to watch for |
| --- | --- |
| [Invoice](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Invoices.mp4) · [Support](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Support.mp4) · [DevOps](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-DevOps.mp4) | See why a good score, an approval or a green build can still leave a question unanswered. Inspect a separate receiving app. |
| [FlightDesk](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-FlightDesk.mp4) | Connect a Python app and follow a seat that changes after the draft passes. |
| [Shopify](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Shopify.mp4) · [Hugging Face](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Hugging-Face.mp4) | See two live public reads and two hosted Gemini corrections. Inspect the [exact inputs and recheck them offline](docs/CATALOG_CHECKS.md). |
| [Python, Gemini and n8n](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Connect.mp4) | Send the same question through two routes. Compare the replies, scores and saved receipts. |

**[Would you trust a 5/5?](examples/Relay-Score-Replay.html)** · Choose **Download raw file** on GitHub. Open the HTML, change the score cutoff and see why a bad invoice gets through. Inspect the [nine recorded answers and the checks behind the replay](docs/hackathon/effort.md).

**[Try 20 invoice decisions offline](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Invoice-Challenge.html)** · Download the HTML and open it in a browser. One case includes a recorded judge score. The other 19 are constructed tests. You can see each failed rule and try a timed review. [What changed after the first four failures](docs/hackathon/invoice-review.md).

### Try it in one command

Extract the [source ZIP](https://github.com/himanshu-sharma-dev1/Relay/archive/refs/tags/v0.4.0.zip) on macOS or Linux with **Python 3.12, uv, Node.js 22.17+ and npm**. In the extracted folder, run

```sh
bash "Relay Examples.command" --rehearse
```

Allow dependency downloads on first launch. In the paired browser choose **Guided demos → Invoices**. Select **Recheck Gemini runs** to reproduce the arithmetic failure offline. Choose **Back to steps**, open IV-275, correct the fictional source, inspect the revision, approve the return and collect it. **Ctrl+C** stops the rehearsal and discards its temporary records. No API key is needed. The other exercises cover a risky refund, a failed build, an altered seat, two public catalog checks and a new client using Python and n8n.

**How to read the evidence.** Practice uses scripted AI and independent local applications. [Recorded hosted checks](docs/demos/README.md#what-to-run-before-presenting) used Gemini. In the [Python and n8n experiment](docs/demos/evidence/parcel.json), two judges scored the same response 4/5 and 5/5. The step after judging is to verify the result against the source and the receiving application.

## Check a public record

Open **AI workspace → Connect an app**. Pick **Shopify** or **Hugging Face**. Select **Compare fields** and **Replay Gemini proposal**. Inspect the original response and recheck it. Both recorded examples work without a key. The private workspace also supports fresh reads and optional hosted suggestions.

[Try a different product, model ID or JSON file](docs/CATALOG_CHECKS.md). The product API serves a fictional Shopify store for the video. The Hub connector reads only public metadata. Both integrations are read-only.

## Bring your own app

1. Open **AI workspace → Connect an app**. Compare the sample booking or paste two JSON records. Preview saves nothing and requires no model or key.
2. Register your app. Choose data checks, trace intake or a published agent. Copy the example for your current port or download a starter. Keep keys on your backend.
3. Follow the [booking tutorial](docs/CONNECT_APP.md). An incorrect draft stops before a write. A corrected draft matches. Now change a seat in the destination and see where the two records diverge.

[Python and Node.js](docs/CONNECT_APP.md#connect-your-code) · [HTTP contract](docs/CONNECT_APP.md#what-is-stored-and-what-is-verified) · [Local n8n](docs/CONNECT_APP.md#connect-local-n8n) · [OpenTelemetry, LangChain and MCP](docs/DEVELOPER.md)

The API runs on the same machine. A custom app can report what it read. Only the three dedicated readers independently check returns in these examples. Treat a match as one input to your own approval process.

![The source matched, then the booking app reported a changed seat](docs/demos/flightdesk.png)

## Follow a real request with scripted responses

Open **Relay Examples.command** on macOS or run `.venv/bin/python scripts/showcase.py --open` after the setup below. This opens a separate [practice workspace](http://127.0.0.1:1655) and three local web apps. They exchange real HTTP requests and persist records in their own databases. All practice AI replies and usage figures are simulated. No model, GitHub account or API key is required for the walkthrough.

- [Support](http://localhost:1661/?case=FD-356) shows a refund promise blocked by policy. Compare a new prompt on that exact request.
- [DevOps](http://localhost:1662/?case=demo-86081-1) shows a failed build followed by a successful rerun. Import a stripped-down attempt from Build monitor.
- [Invoices](http://localhost:1663/?case=IV-275) shows a $50 mismatch. Correct the source, extract it again, approve it in Relay and collect the verified ledger entry.

Open [App outcomes](http://127.0.0.1:1655/?view=developer&focus=requests) in Practice. Pick **Judge disagreements** to see why a high model score can still leave work blocked. Select an invoice and choose **Follow session** to see its attempts, checks and receipts. Turn those attempts into a regression dataset or [estimate the cost of a verified return](http://127.0.0.1:1655/?view=traces&focus=cost). For your own project, download a [Python or Node starter](docs/DEVELOPER.md#download-a-starter).

[Follow the three paths](docs/PHASE_6_APPLICATIONS.md) · [How the SDK handles approvals](docs/DEVELOPER.md#reviewed-returns)

## Start on port 1654

Install Python 3.12, uv, Node.js 22.17+ and npm. Open **Relay Live.command** on macOS, or run these commands from the checkout.

```sh
uv sync --frozen
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python scripts/live.py --open
```

In a fresh **AI workspace**, choose **Install sample project**. Inspect a customer question, compare two versions of a copilot and preview a review pipeline without credentials. For hosted runs, add a Gemini key in **Agent lab**. Use approved inputs only. The private launcher keeps credentials on the server and runs no local model.

**Essentials** keeps nine common destinations in the private sidebar. Switch to **All tools** or use ⌘K / Ctrl+K for the full directory. On Home, choose a task in **Execution history**, select a bar and open its run. Links beneath the trace lead back to the matching records. **Connections** shows what Relay has received and whether a client can send new requests.

To present a run, choose **AI workspace → Take a tour**. Follow a request from its source through model checks, approvals and independent read-back. The full tour covers all 28 sidebar entries. Navigation alone makes no model calls.

To explore the operations screens with your own data, create a ticket or invoice in **Fielddesk**. **Load four examples** adds the same fictional inputs as the standalone client. Each draft starts unprocessed. **Make test case** opens editable labels derived from the source.

![Two versions of the training assistant with a highlighted prompt change and typed variables](docs/images/prompt-comparison.png)

*An editable training example. Each comparison can open a labeled experiment with the two selected versions.*

| Stage | What you can do |
| --- | --- |
| Build | Create immutable agent versions, compose prompts with variables, attach searchable documents and chat with citations. Chain up to five steps with conditions and human checkpoints. |
| Observe | Inspect stage timings and errors, review answers, compare provider token counts and estimate spend by model, task, agent or day. Trace external code through the SDK or OpenTelemetry. |
| Evaluate | Import labeled cases, run two versions side by side, add a Gemini judge and check for regressions, high latency or excessive spend before publishing. |
| Operate | Invoke a published revision, inspect receipt reads and replays, approve a checked local draft and verify the result in Fielddesk. |

Connect [Python, Node.js, LangChain callbacks, OpenTelemetry, MCP or local n8n](docs/DEVELOPER.md) through the Developer hub. The private workspace runs on this machine. Hosted Zapier, Make and third-party CRM accounts are separate integrations.

## Start with a real task

| Project | What to try | What establishes success |
| --- | --- | --- |
| DevOps Copilot | Connect your repository and inspect a failed GitHub Actions run | The reported result and first failed step match the observed job evidence |
| Support desk | Import a Fielddesk ticket, change the prompt and compare two replies | A valid policy reference and a reviewed draft received by the separate client |
| Document intelligence | Run a valid and an inconsistent invoice | The arithmetic check blocks the incorrect total even if extraction earns a perfect judge score |

Follow [the three-project walkthrough](docs/PROJECTS.md) to connect a repository, seed the independent queue and inspect the returned drafts. GitHub is optional for support and invoices.

### Why a perfect score can still be a failure

Gemini correctly extracted a $275 invoice total and the judge awarded 5/5. The printed subtotal and tax added up to $225. Relay caught the $50 difference and blocked the return to Fielddesk.

![Invoice extraction earned five out of five while an independent check blocked a fifty dollar mismatch](docs/images/invoice-check.png)

## Explore automation without credentials

Install Python 3.12, uv, Node.js 22.17+ and npm. From the repository root on macOS or Linux run

```sh
bash scripts/start.sh
```

Open [the console](http://127.0.0.1:8765). The first launch installs locked dependencies, builds React, migrates SQLite and starts Django through Gunicorn. Stop it with Ctrl+C. Use `PORT=8768 bash scripts/start.sh` to change the port. The local demo requires no AI key, customer data, Docker or external workflow service.

## Two-minute demo

1. Choose **All enquiries**, then **No owner**. The automation succeeded, but the destination job has no assigned desk.
2. Choose **Investigate** to see the recommendation and supporting facts. Reopen the case to retrieve the saved report.
3. Choose **Preview change**, enter a review reason and select **Approve & verify**. Relay writes to a synthetic record and reads it back. Open **Timeline** for the audit events.
4. Under **Simulate a handoff**, choose **Response lost after save**. A transport timeout can coexist with a verified job. No second create is offered.
5. Choose **CRM offline**. Check that Relay reports unknown instead of missing. Reset the demo to restore the 15 original cases in this browser session.

### Rehearse a workflow

In **Flow builder**, rehearse a draft against the current queue. Compare the proposed changes with a saved version, select a case and inspect the decision path before approving a local action.

![Workflow rehearsal with fifteen cases split across two branches](docs/images/flow-rehearsal.png)

## Automation foundation

| Capability | Boundary |
| --- | --- |
| Django, DRF and PostgreSQL or SQLite | Signed intake, deduplication, quarantined conflicts, scoped reads and revision history |
| React and TypeScript | Inbox, status filters, search, evidence, investigation, assignment, simulation and JSON export |
| Redis and Celery | Periodic independent reads, retry scheduling and lease recovery for integration workspaces |
| n8n | Importable webhook workflow and an HTTP CRM simulator. No vendor account required |
| Investigation | [Agent lab](docs/AGENT_LAB.md) uses LangGraph and LangChain Core for scoped evidence gathering, with optional Gemini planning |
| Recovery | One sandbox-only owner assignment with expiry, version checks and read-back. The demo simulates both roles |
| CI | PostgreSQL tests, replay, lint, frontend build and Chrome interaction checks |

This is an engineering preview. Use synthetic records. No production CRM mutations, actual client communications, automatic incident resolution by a model or public multi-tenant hosting are enabled.

## Engineering guides

- [Private workspace tutorial](docs/WORKSPACE.md)
- [Client API, tracing and integration examples](docs/DEVELOPER.md)
- [Real GitHub Actions monitor](docs/BUILD_MONITOR.md)
- [Agent lab and Gemini setup](docs/AGENT_LAB.md)
- [Connector catalog](docs/PLUGINS.md)
- [Operations](docs/OPERATIONS.md) and [scenario studio](docs/STUDIO.md)
- [Flow builder and read-only rehearsals](docs/PLAYBOOKS.md)
- [Runbook and integration setup](docs/RUNBOOK.md)
- [Test results and scope](docs/RELEASE.md)
- [Features and future scope](docs/FEATURES.md)
- [System design](docs/ARCHITECTURE.md)
- [Technology decisions](docs/TECH_STACK.md)
- [Operator console](docs/OPERATOR_CONSOLE.md)
- [Eight-week delivery plan](docs/IMPLEMENTATION_PLAN.md)
- [Verification contract](docs/VERIFICATION.md)
- [Contributing](CONTRIBUTING.md)

The original design documents describe targets. The runbook and release notes describe what is implemented and how to verify it.
