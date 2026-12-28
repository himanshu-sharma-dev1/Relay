# Relay

**Run an AI task, inspect its trace, evaluate the result and verify the handoff.** Relay connects a private Gemini workspace to GitHub Actions and a small standalone support and invoice queue. A separate automation lab demonstrates why a successful workflow can still fail its customer.

[Product direction](docs/RELAY_ONE.md) · [Connected walkthrough](docs/PROJECTS.md) · [Build](docs/BUILD.md) · [Observe](docs/OBSERVE.md) · [Evaluate](docs/EVALUATE.md) · [Operate](docs/OPERATE.md)

## Start with a real task

| Project | What to try | What establishes success |
| --- | --- | --- |
| DevOps Copilot | Connect your repository and inspect a failed GitHub Actions run | The reported result and first failed step match the observed job evidence |
| Support desk | Import a Fielddesk ticket, change the prompt and compare two replies | A valid policy reference and a reviewed draft received by the separate client |
| Document intelligence | Run a valid and an inconsistent invoice | The arithmetic check blocks the incorrect total even if extraction earns a perfect judge score |

For the private AI workspace on port 1654 follow the [setup guide](docs/PROJECTS.md). After setup, open **Relay Live.command** on macOS. Generation uses your Gemini access. GitHub is optional for support and invoices. Use synthetic or explicitly approved text. No model runs on the local machine.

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
