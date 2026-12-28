# Relay

**Did the enquiry reach the right person?** Relay checks the handoff from a source form through an automation to a CRM. Operators can compare the intended outcome with independent evidence, investigate a discrepancy and approve a correction in an isolated sandbox.

## Try it locally

Install Python 3.12, uv, Node.js 22.17+ and npm. From the repository root on macOS or Linux run

```sh
bash scripts/start.sh
```

Open [the console](http://127.0.0.1:8765). The first launch installs locked dependencies, builds React, migrates SQLite and starts Django through Gunicorn. Stop it with Ctrl+C. Use `PORT=8768 bash scripts/start.sh` to change the port. The local demo requires no AI key, customer data, Docker or external workflow service.

## Two-minute demo

1. Open **No owner**. The automation succeeded, but the destination job has no assigned desk.
2. Choose **Investigate** to see the recommendation and supporting facts. Reopen the case to retrieve the saved report.
3. Choose **Preview change**, enter a review reason and select **Approve & verify**. Relay writes to a synthetic record and reads it back. Open **Timeline** for the audit events.
4. Under **Simulate a handoff**, choose **Response lost after save**. A transport timeout can coexist with a verified job. No second create is offered.
5. Choose **CRM offline**. Check that Relay reports unknown instead of missing. Reset the demo to restore the 15 original cases in this browser session.

## What runs today

| Capability | Boundary |
| --- | --- |
| Django, DRF and PostgreSQL or SQLite | Signed intake, deduplication, quarantined conflicts, scoped reads and revision history |
| React and TypeScript | Inbox, status filters, search, evidence, investigation, assignment, simulation and JSON export |
| Redis and Celery | Periodic independent reads, retry scheduling and lease recovery for integration workspaces |
| n8n | Importable webhook workflow and an HTTP CRM simulator. No vendor account required |
| Investigation | Deterministic recommendations by default. Optional model selects a permitted check for synthetic evidence |
| Recovery | One sandbox-only owner assignment with expiry, version checks and read-back. The demo simulates both roles |
| CI | PostgreSQL tests, replay, lint, frontend build and Chrome interaction checks |

This is an engineering preview. Use synthetic records. No production CRM mutations, actual client communications, automatic incident resolution by a model or public multi-tenant hosting are enabled.

## Engineering guides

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
