# Contributing to Relay

Start with the [architecture](docs/ARCHITECTURE.md) and the current [weekly acceptance test](docs/IMPLEMENTATION_PLAN.md). Keep a change focused on one observable behavior.

1. Describe the business outcome and supply a failing example with synthetic data.
2. Identify the owning domain. Keep views, tasks and UI components thin. Cross-domain callers use a small public service or query.
3. Include the smallest relevant test, permission checks and migration notes. Document how to disable or roll back a new write path.
4. Update affected contracts and run `python3 scripts/check_docs.py`. Add runtime test commands when the implementation is introduced.
5. In the pull request list what changed, how it was checked, what remains uncertain and any operator action required.

Do not commit customer records, private integration exports, proprietary code, credentials, local databases or model transcripts. Use synthetic references in screenshots and fixtures. Keep demo credentials separate from real systems. Review automated suggestions as untrusted inputs.
