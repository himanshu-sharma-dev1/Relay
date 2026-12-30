# Working on Relay

## Product promise

Relay helps engineers run, inspect, evaluate and verify AI-assisted work. Read [Relay One](docs/RELAY_ONE.md) and [the three connected examples](docs/PROJECTS.md) before extending the product. Preserve a complete path from source to checked outcome. When adding a project, define its input, model boundary, deterministic checks, trace, failure case and independently observable result. Clearly label planned capabilities.

The automation foundation answers a dispatcher's question. Did the enquiry reach the intended team, and what can I safely do next? Start from an independent expectation, follow the automation attempts, then verify the destination. An HTTP 200 or an AI response cannot establish business success. Optimize the time it takes an operator to reach the right decision.

Use [the release guide](docs/RELEASE.md) and [the runbook](docs/RUNBOOK.md) for shipped behavior. Read [the product brief](docs/FEATURES.md), [console contract](docs/OPERATOR_CONSOLE.md), [architecture](docs/ARCHITECTURE.md) and [eight-week plan](docs/IMPLEMENTATION_PLAN.md) for intent. Keep documented limitations until a reproducible check replaces them.

## Before changing behavior

- Follow a representative enquiry from source through evidence and operator action. Write the expected result for success, uncertainty and repeat delivery. Preserve returning customers with distinct enquiry IDs.
- Check the current branch, local changes and existing migrations. Keep user work, videos and examples intact. Never commit credentials, imported records, virtual environments, databases, model weights or machine-specific settings.
- Keep one Django project. Use small apps for domain logic and React components for interactions. Keep pure matching rules in verification, provider I/O in connectors, authorization at the workspace boundary, and state transitions in services. Avoid new infrastructure until the request needs it.
- Add a real route and failure state behind every visible action. Do not advertise an integration based on configuration alone. State whether connectivity is configured, tested, unavailable or simulated.

## Invariants

- Authenticate signed intake before storing events. Isolate every query, task, cache key, export and action by workspace. Check roles on the server. Session demo runs, historical exports and authenticated accounts have different permissions.
- A stale, partial, conflicting or failed read is unknown. A missing record requires a complete lookup after the deadline. Never convert an uncertain write into a second create. Preserve revisions and distinguish workflow warnings from the outcome.
- Keep credentials on the server. Minimize evidence, validate outside input and treat all text as data. AI may ask a question or suggest an allowed check. Always preserve evidence and the rules path. A model cannot approve, resolve or change data.
- Recovery stays inside an explicitly supported sandbox. Bind a plan to a target, revision, exact change, expiry and reviewer. Re-read before acting, handle duplicate approvals and prove the outcome after a change. No real messages, merges, deletions or speculative writes.

## AI project boundaries

- Keep personal inputs and Gemini credentials isolated from the anonymous lab. Use only hosted Gemini for these projects. CI runs with controlled responses and no personal files. Never run local inference.
- Check explicit input inspection, same-input comparison, stale source rejection, missing token usage, provider failure and conflicting returns. Judge scores are advisory. Keep the intentionally inconsistent invoice blocked even when extraction is perfect.
- Preserve the walkthrough as a read-only guide. Exercise connected sources and the empty starter. A navigation step must never submit a prompt, run a workflow, publish an agent or change a receipt.
- When a feature adds a screen, cover its entry, its failure state and how to reach the underlying record. Keep usage estimates tied to original model runs. Rescoring must not add spend or overwrite earlier labels.
- Run the field comparison against the same reference in preview and in the SDK. Keep submitted values out of the check history. An app-reported read is never an independent receipt. Verify new examples with a fresh app, a wrong field and a working correction.
- Preserve the four project stages and avoid adding a new destination until it has an independent verification path. Prefer an end-to-end example with a proven receipt to a disconnected settings panel.

## Design and accessibility

- Give the operator a stable place to scan, a focused case and a clear next action. Keep the handoff path interactive. Source, automation and destination each have their own evidence. Derive every number and state from the active scope.
- Use the shared typography, color tokens, route motif and status vocabulary. Keep tabular numerals legible, use text alongside color, respect reduced motion and provide visible keyboard focus. Avoid decorative metrics, fake activity and generic dashboard tiles.
- Preserve selection, filters and edits across refresh. Never silently switch the case under a reviewer. Check loading, empty, failure, expired access and long identifiers. Verify keyboard operation and inspect screenshots at 390, 768 and 1440 CSS pixels.

## Review loop

For the [seven guided cases](docs/demos/README.md), use the [demo review skill](.agents/skills/relay-demo-review/SKILL.md). Keep public captures synthetic and distinguish recorded scores from current rule checks. Never publish private conversations, machine settings, credentials or pairing links.

1. Add a failing contract test for the affected rule or workflow. Exercise authorization, repeated requests, provider failure and stale evidence where relevant. Add sanitized fixtures for new adapter shapes.
2. Run `bash scripts/check.sh` and the relevant integration checks in the runbook. Run the Chrome workflow with `npm --prefix frontend test` against a fresh local server. Use PostgreSQL for concurrency assertions. Keep provider tests separate from offline checks.
3. Inspect the actual page and exported data. Compare the outcomes with the original source. Document what ran, what was simulated, what requires credentials and how to reproduce the result.
4. Keep each commit reviewable. Update the runbook and release guide when a setup step, permission, capability or limitation changes. Check the diff for secrets and accidental artifacts. Push only on user authorization and verify CI when publishing.
