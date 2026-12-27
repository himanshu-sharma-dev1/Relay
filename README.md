# Relay

**Did the enquiry reach the right person?** Relay is a proposed operations console for teams that use automation to move customer enquiries into a CRM. It compares the source record with the destination, explains discrepancies and lets an operator review a safe next step.

**Status — design and fixtures.** This repository contains the product specification, architecture decisions, delivery plan and synthetic acceptance cases. The Django application, React console and live integrations are planned.

## The first demonstration

A customer requests an air-conditioning repair. An automation sends the job to a CRM. The CRM saves it, but the response times out. A blind retry could create another job.

1. Replay the enquiry and watch the transport timeout appear on the timeline.
2. Look up the independent CRM record by its external enquiry ID.
3. Compare the requested service, branch and owner with the stored values.
4. Show why a second create would be wrong. Repeat with a genuinely missing record and preview a controlled repair.
5. Disconnect the CRM. The outcome must stay **unknown** until fresh evidence arrives.

This is the same workflow in three conditions. It lets a reviewer distinguish an automation error from a customer outcome.

## Read the plan

| Document | What it answers |
| --- | --- |
| [Features and scope](docs/FEATURES.md) | Who uses Relay, what ships first and what can wait? |
| [Architecture](docs/ARCHITECTURE.md) | Who owns the data, how are failures handled and what can the AI do? |
| [Technology decisions](docs/TECH_STACK.md) | Why Django, when React earns its place and when to add infrastructure |
| [Operator console](docs/OPERATOR_CONSOLE.md) | How an operator moves from an alert to a verified resolution |
| [Eight-week plan](docs/IMPLEMENTATION_PLAN.md) | Weekly deliverables, effort, acceptance tests and scope cuts |
| [Verification and evaluations](docs/VERIFICATION.md) | Matching rules, failure fixtures, AI evaluations and release gates |
| [Contributing](CONTRIBUTING.md) | How to change one capability safely |

## Try the repository checks

With Python 3.11 or newer, run `python3 scripts/check_docs.py` from the repository root. No installation, API keys or external calls are required. This checks documentation links and fixture consistency. It does not execute the proposed application.

The [synthetic fixture set](examples/lead_cases.json) is the first implementation contract. The first milestone is a deterministic verifier that produces the expected decisions without using a language model.
