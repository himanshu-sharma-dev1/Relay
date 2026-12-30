---
name: relay-demo-review
description: Verify Relay’s connected applications, booking check and Parcel Desk integration, distinguish a blocked record from failed inference, and inspect evidence before publishing a walkthrough or changing approvals, client fixtures or the Practice guide.
---

# Review a Relay demonstration

Read AGENTS.md. Use the checked-out release and disposable ports 11655 and 11661–11663. Preserve normal profiles, screenshots and receipts. Build the frontend with npm, then run `.venv/bin/python scripts/showcase.py --exercise` with Chrome installed. This tests local HTTP and stores with scripted AI.

Check these invariants in frontend/connected.e2e.mjs and the exercise output.

- IV-275 fails arithmetic. Only corrected version 2 receives a receipt, even after a recheck. A model score cannot override the failure.
- FD-356 remains held after a successful comparison. FD-205 rejects an outdated approval. FD-418 delivers to a local outbox only.
- Build 81 keeps distinct attempts. Missing job evidence blocks 82. Build 83 archives a report. Export and reimport a reduced monitor record separately.
- Parcel Desk reads one saved result and replays the same request. A client receipt cannot establish a business outcome. Check the four n8n exports with an installed CLI when available.

- In **Connect an app**, preview an altered booking without creating a grant. Register a caller and run the kits in a separate directory. The booking app must hold the altered proposal, read back a correct SQLite row and detect a changed seat with `--drift`. Check its trace in both directions. Keep app-reported results distinct from independent receipts.
- Run `python3 -IS scripts/check_invoices.py`. Keep all 20 expected decisions fixed, including CRLF and mixed currencies. Use the offline challenge before looking at the answers if testing with people. Keep automated trials out of human results.

- In **Shopify** and **Hugging Face**, compare the captured listing, replay the exact recorded response, check its fields and export the report. Keep the original hold. A changed draft must not accept the old recording. Keep live catalog reads separate from explicit Gemini suggestions.
- A guided video link should match its release asset. Keep all seven application links, the quick preview, full film, interactive player and transcript in sync when making a release.

For a manual pass run `bash "Relay Examples.command" --rehearse` after the exercise exits. Pair the browser and check all seven Guided demos links at 390, 768 and 1440 pixels. Open Recheck Gemini runs. Compare the nine recorded responses to checks calculated locally. Select an unavailable judge and verify it has no score. Use Ctrl+C to clear the temporary profile.

Preview inputs using `python scripts/demo_probe.py`. If hosted inference is requested and the private profile is configured, add `--hosted --case invoice`, substituting support or devops as needed. Each invocation can consume two calls. Stop on provider errors and report the failing span. Treat a missing judge as unavailable. The support policy probe uses a different task from the connected handbook agent.

Report commit, command, input, expected and actual checks, observed receipt, provider mode, gaps and any changed files. Keep keys, pairing links, local records and private transcripts out of published evidence.
