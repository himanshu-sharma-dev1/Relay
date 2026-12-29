---
name: relay-demo-review
description: Verify Relay's three connected application demos, distinguish a blocked record from failed inference, and inspect evidence before publishing a walkthrough or changing approvals, client fixtures or the Practice guide.
---

# Review a Relay demonstration

Read AGENTS.md. Use the checked-out release and disposable ports 11655 and 11661–11663. Preserve normal profiles, screenshots and receipts. Build the frontend with npm, then run `.venv/bin/python scripts/showcase.py --exercise` with Chrome installed. This tests local HTTP and stores with scripted AI.

Check these invariants in frontend/connected.e2e.mjs and the exercise output.

- IV-275 fails arithmetic. Only corrected version 2 receives a receipt, even after a recheck. A model score cannot override the failure.
- FD-356 remains held after a successful comparison. FD-205 rejects an outdated approval. FD-418 delivers to a local outbox only.
- Build 81 keeps distinct attempts. Missing job evidence blocks 82. Build 83 archives a report. Export and reimport a reduced monitor record separately.

Preview inputs using `python scripts/demo_probe.py`. If hosted inference is requested and the private profile is configured, add `--hosted --case invoice`, substituting support or devops as needed. Each invocation can consume two calls. Stop on provider errors and report the failing span. Treat a missing judge as unavailable. The support policy probe uses a different task from the connected handbook agent.

Report commit, command, input, expected and actual checks, observed receipt, provider mode, gaps and any changed files. Keep keys, pairing links, local records and private transcripts out of published evidence.
