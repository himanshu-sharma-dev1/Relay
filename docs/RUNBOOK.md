# Relay operator runbook

[Home](../README.md) · [Release checks](RELEASE.md) · [Synthetic fixtures](../examples/lead_cases.json)

## Check your own application

Open **AI workspace → Connect an app**. Preview two JSON objects without creating an app or making a provider call. For repeatable checks, see [the booking walkthrough](CONNECT_APP.md). Use only opaque IDs, field names and timing labels. Keep keys on the backend and revoke them in **Clients** when finished.

A source mismatch is a completed check with a `hold` result. Stop the write in your code. A `reported_mismatch` means the app read a different result after the source check. Inspect the reported fields and trace. Do not re-send the write because a comparison or a response failed. Retry an identical check with the original key and ID. A changed answer needs a new ID. The preview and app-based checks do not verify third-party databases independently.

## Public product and model checks

Choose **Connect an app → Shopify** or **Hugging Face**. Start with the original draft, compare it, replay the captured Gemini answer and recheck. The two [recordings and live instructions](CATALOG_CHECKS.md) apply to public catalog data only. A live read requires the private workspace and access to the selected public service. A hosted suggestion requires configured Gemini access and one available request. Read failures and expired snapshots require a new read. Never infer product availability or model capabilities from an error.

## Practice apps

For a first run use `bash "Relay Examples.command" --rehearse` from the source folder on macOS or Linux. After the build, `.venv/bin/python scripts/showcase.py --rehearse` does the same thing. The temporary workspace pairs a browser on 11655 and starts three clients on 11661–11663. **Guided demos** opens a case or Developer hub. The guide never submits an action. Stop the terminal with Ctrl+C to discard the rehearsal. A saved Practice workspace on 1655 can stay open. The separate session and CSRF cookies let both tabs work in the same browser. Stop the rehearsal before using `--exercise`, which needs those temporary ports.

[Four guided demos](demos/README.md) · [Searchable transcript](demos/transcript.md) · [Python example](../examples/parcel_demo.py)

With Node 22.17+, Python 3.12 and uv installed, open **Relay Examples.command** on macOS. For a terminal launch run `uv sync --frozen`, `npm --prefix frontend ci`, `npm --prefix frontend run build`, then `.venv/bin/python scripts/showcase.py --open`. Run the last command again to pair a new browser while the service is running. Keep the launcher open. Ctrl+C stops its children.

[Practice](http://127.0.0.1:1655) uses its own browser session. The Python apps serve tickets and build attempts on localhost ports 1661 and 1662. The Node ledger uses 1663. The launcher checks port availability before startup. The apps are loopback examples with no per-user login. Only use synthetic inputs on a trusted machine. The ignored `.relay-examples/` directory holds private client settings and separate SQLite stores. Leave it out of source control and backups shared with others. The launcher strips provider and database settings. Practice never needs the owner's keys.

For an isolated Chrome exercise, run `.venv/bin/python scripts/showcase.py --exercise`. This uses a temporary directory and ports 11655 and 11661–11663. Your regular practice workspace can stay open. It verifies sign-in, a blocked refund, a corrected invoice, a saved report, stale review and read-back across processes. The separate n8n dispatch still requires the local lab and a manual checkpoint. See [the examples](PHASE_6_APPLICATIONS.md) for each path.

If the client loses a response, use its recovery action before generating again. A revoked key or a newly published revision can disable that client. A missing, stale or conflicting read requires inspection. Inspect the destination before attempting any recovery.

### Inspect the connected apps

1. Open [App outcomes](http://127.0.0.1:1655/?view=developer&focus=requests) after pairing. Filter by application and **Judge disagreements**. Choose a held return to inspect its rule failures or compare a candidate prompt. Select **Create test set** to review up to 20 same-app cases before saving. The dataset export includes inputs and labels. Keep it private.
2. Choose **Follow session** on a request with a session ID. Use **Export metrics** for an identifier-free comparison. The [cost panel](OBSERVE.md#inspect-costs-by-outcome) links individual returns back to the receipt.
3. Run the isolated Chrome exercise above to check the invoice correction, review and read-back, session navigation, partial pricing, regression set, CSV/JSON round trips Python and Node starter archives, plus the FlightDesk comparison before and after a SQLite write. It creates scoped keys only in its temporary profile and invokes no hosted model.

In the paired [Connections screen](http://127.0.0.1:1654/?view=connections), select **Check connections** to read the configured Gemini model listing, the first monitored repository's Actions metadata, the local MCP tool schema and the enabled workflow lab's health. Each probe can be retried separately. No prompt, workflow, app draft or webhook is submitted. Practice skips Gemini and GitHub. MCP may require explicit schema approval. A disabled dispatch lab stays disabled.

### Verify the four n8n downloads

If n8n is already installed locally, run `.venv/bin/python scripts/showcase.py --exercise --n8n-bin /absolute/path/to/n8n`. This optional exercise imports the browser downloads into a temporary n8n profile, attaches temporary Header Auth credentials and runs four manual triggers against port 11655. The new app workflows must hold the incorrect booking and save a timing trace with no inference. The intake must create a queued request with zero steps executed. The agent workflow must create one scripted result and read its receipt once. The exercise removes its temporary profile on exit.

## Private workflows and evaluations

Use [the evaluation guide](PHASE_4_EVALUATION.md) to test a prompt change without publishing it. Inspect input before requesting a judgment or a suggestion. Publishing and rollback act on the exact revision in the preview.

Use [AI workflows](PHASE_5_AUTOMATION.md) for versioned routing. To exercise the n8n path, start the existing lab separately. With the local services available, run `RELAY_TEST_LAB=1 .venv/bin/python manage.py test tests.test_workflows tests.browser_team.TeamBrowserTest.test_automation` after building the frontend. This check uses a disposable database, recorded Gemini replies, the actual loopback n8n workflow and its CRM sandbox. Without the flag the browser exercises a controlled adapter. Keep `RELAY_WORKFLOW_LAB` disabled in the private profile when presenting personal evidence.

## Local preview

See [Flow builder](PLAYBOOKS.md) for a walkthrough of editing, comparing and approving incident workflows. This uses the same server.

Run `bash scripts/start.sh` from the repository root. The preview listens on loopback. A browser session owns one synthetic workspace. Resetting it removes only that session's synthetic records. The fixtures use a frozen clock, so a pending fixture remains pending until you change its scenario. The self-contained preview uses SQLite and requires no workers.

Use a separate browser profile for simultaneous demonstrations. The first page load creates a workspace. Avoid exposing this local demo to the internet. Expired sessions do not automatically purge workspaces.

### Run checks

```sh
npm --prefix frontend ci
bash scripts/check.sh
# In a separate shell while the local console is running
npm --prefix frontend test
.venv/bin/python scripts/benchmark.py
```

The browser test uses installed Chrome. To use bundled Chromium, install it from the frontend directory with `npx playwright install chromium` and set `RELAY_BROWSER=chromium`. The benchmark launches a new synthetic session and times 100 sequential inbox reads after five warmups. It does not measure video, model inference or maximum concurrency.

## Integration workspace

Use a separate, disposable PostgreSQL database and Redis instance. Keep the demo in a different browser profile. The integration mode accepts signed source events and reads the independent CRM simulator. All correction actions remain disabled there.

### Environment

Run the following once in a shell. Keep the generated secrets private and consistent across the server, workers and submitter. Export your database password separately if your local database requires it. The example assumes an existing local database and role named relay. Choose a dedicated Redis database.

```sh
uv sync --frozen
source .venv/bin/activate
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=relay PGDATABASE=relay
export REDIS_URL=redis://127.0.0.1:6379/0
export DJANGO_SECRET_KEY="$(openssl rand -hex 40)"
export RELAY_SOURCE_KEYS="$(python -c 'import secrets,json; print(json.dumps({"form":secrets.token_hex(32)}))')"
export RELAY_CRM_URLS='{"form":"http://127.0.0.1:8766"}'
export RELAY_DEMO=0
python manage.py migrate
python manage.py createsuperuser --username relayadmin
python manage.py enroll relayadmin --source form --name "Integration lab"
```

The superuser is for local setup. For scoped access create an ordinary user through Django Admin and enroll that account with `--role viewer` or `--role operator`. Use one membership per user. The workspace source must match the signing key and CRM URL map. The signing key protects the intake endpoint. The HTTP simulator itself is loopback-only and unauthenticated.

### Start the local integration in that same shell

Build and collect assets once with the preview launcher first. The following commands reuse the current environment and keep each process ID available for shutdown.

```sh
python scripts/crm_sandbox.py & CRM_PID=$!
celery -A config worker -P solo -l INFO & WORKER_PID=$!
celery -A config beat -l INFO & BEAT_PID=$!
gunicorn --bind 127.0.0.1:8767 config.wsgi & WEB_PID=$!
```

Open [integration mode](http://127.0.0.1:8767) in a separate browser profile and sign in. Use a single scheduler per environment. A scan runs every 15 seconds. The CRM simulator stores only synthetic records in memory.

### Send an enquiry

1. In a local n8n instance on the same host, import [this workflow](../examples/n8n.json). Inspect its HTTP destination and activate it. Use a dedicated local n8n instance without production credentials.
2. Use the production webhook URL shown by your instance. In the example, n8n is on port 5679. The script first persists the expectation in Relay and then posts a copy to n8n.
3. Compare the printed enquiry ID with the console after a scan. The source attempt reports submission, not a separate n8n run callback. The worker verifies the job by reading the CRM.

```sh
python scripts/submit.py --relay http://127.0.0.1:8767 --workflow http://127.0.0.1:5679/webhook/relay-demo
# Bypass n8n and write directly to the local CRM
python scripts/submit.py --relay http://127.0.0.1:8767 --direct
# Simulate a dropped trigger by storing only the expectation
python scripts/submit.py --relay http://127.0.0.1:8767
```

Without a worker, run `python manage.py check_due` to process one batch. An unmatched complete lookup becomes missing after five minutes. A failed lookup remains unknown. After an interrupted read, wait for its two-minute lease to expire. New delivery attempts can invalidate an older lease. Verified jobs are rechecked only on new deliveries.

Stop only the processes started in this shell with `kill "$WEB_PID" "$BEAT_PID" "$WORKER_PID" "$CRM_PID"`. Stop your separate n8n instance independently.

## Adapter contracts

- **Intake:** POST a JSON object to `/api/v1/events/form` with schema_version 1, event_id, enquiry_id, submitted_at (UTC ISO timestamp), branch and attempt. Set X-Relay-Time to UNIX seconds and X-Relay-Signature to the hexadecimal HMAC-SHA256 of the timestamp, a period and the exact body bytes. Use a distinct signing key per source and a clock within five minutes. See [the example sender](../scripts/submit.py).
- **Retry:** Preserve the event ID and identical body bytes when resending a delivery. Refresh only the signed timestamp. Reusing an event ID with different content returns 409. A subsequent attempt uses a new delivery ID and the original enquiry ID, branch and submission time.
- **Destination:** GET /jobs with enquiry_id and cursor. Return as_of, complete, jobs and optional next_cursor. Each job has job_id, enquiry_id, branch and nullable owner. Lookups must be fresh within 60 seconds and complete in ten pages. Serve this adapter from a controlled service. It is a generic read contract, not a native HubSpot integration.
- **History:** The console shows the 200 most recent enquiries, filtered locally. JSON export omits raw CRM payloads. The demo and integration workspace are intentionally separated.

## Hosted Gemini and private projects

Follow [Agent studio](BUILD.md) to build a versioned prompt and query your own documents.

Double-click **Relay Live.command** to open the private console at [127.0.0.1:1654](http://127.0.0.1:1654). The launcher pairs your default browser. The pairing link expires after 90 seconds and works once. The paired session lasts up to 12 hours. From an unsigned browser, open the launcher again.

Use [the project walkthrough](PROJECTS.md) for the separate, loopback-only personal profile. Repository sync is optional. Start without an allowlist or add `--repo owner/repository` and an Actions read credential. Open **Agent lab → Set up Gemini** to validate one key. Keep it out of the shell command line, source control, screenshots and logs. Project instructions and inspected text go to Google when Run is pressed. Optional scoring sends another request. For the distinct redacted planning path and non-personal configuration, see [Agent lab](AGENT_LAB.md).

The sandbox and private database are isolated. The n8n demo runs via `python3 scripts/lab.py --install` on first use. This starts Relay, a disposable n8n instance and a simulated destination. Stop a plain server on port 8765 first. See [the integration boundaries](OPERATE.md).

### Verify the personal workspace

1. Choose **Take a tour** on Home. For a clean profile, use **Install sample project** and **Fielddesk → Load four examples**. See [the starter](WORKSPACE.md). Never publish private example files or local credential values.
2. Choose **Sync Fielddesk** to reconcile the standalone queue. Use **View handoff** to open the inbox. A verified local draft has a matching run in the receipt. Review the [monitor rules](OPERATE.md) before treating any overdue case as a defect.
3. For an actual model call, inspect the selected input and the daily counter. The private default is `gemini-3.5-flash-lite` and 40 reservations each day. An explicit `RELAY_GEMINI_MODEL` or a saved agent version can still select a different Gemini model. A judge call is another reservation. A provider 503 can leave a failed stage. A 404 may indicate an unavailable model. Verify the model in the selected agent version and start a new, intentional test if appropriate. No provider switch or local inference occurs.
4. Use **Team access → App permissions** to see scope, record counts and key history. A published agent key calls its pinned version. A trace key accepts spans. Both are local. Credentials shown at issuance must be stored in the client environment.
5. In **Plugins → n8n**, **Check services** probes only loopback ports 5679, 8766 and 8765. It reports reachability. **Connect a published agent** opens the manual workflow instructions for port 1654. **Download lab workflow** is the separate simulator exercise.

### Run the checks

Use `bash scripts/check.sh` for formatting, docs, the Node client, SQLite tests, deterministic replay and a frontend build. With isolated test PostgreSQL settings and Chrome available, run the following from the checkout.

```sh
RELAY_AI_PROVIDER=off RELAY_DEMO=1 .venv/bin/python manage.py test
RELAY_DEMO=1 .venv/bin/python manage.py test tests.browser_team
```

The browser suite uses temporary workspaces and controlled AI responses. It exercises the guided tour, two-person sandbox approval, pairing, project checks, previewing an invoice without credentials, offline rescoring and an external Node client. Run `RELAY_TEST_LAB=1 npm --prefix frontend test` with the separate disposable lab running on 8765 to exercise actual n8n and the CRM simulator. Keep the lab separate from personal data.

## Compose preview

```sh
export PGPASSWORD="$(openssl rand -hex 24)"
export DJANGO_SECRET_KEY="$(openssl rand -hex 40)"
docker compose config --quiet
docker compose up --build
```

Keep the same passwords when reusing the PostgreSQL volume. The Compose file starts PostgreSQL, Redis, migrations, the web service, a worker and a scheduler. It does not include n8n or the separate HTTP simulator. Loopback inside a container is private to that container. Use reachable service URLs for a containerized integration. Stop with `docker compose down` to retain the named database volume.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Blank page or old assets | Rebuild React, collect static files and restart the web workers |
| Missing or stale evidence | Check CRM reachability, timestamp, pagination and worker queue before retrying |
| 403 on demo action | Refresh for a session cookie and CSRF token. Check demo mode and allowed hosts |
| 409 on approval | Reload the evidence and review a new preview. Do not force an outdated change |
| No incoming records | Verify the active workspace, source mapping, scheduler and signed submission response |
| Provider failure | Inspect the deterministic report. Disable optional AI while diagnosing the model adapter |

Before any public deployment add account provisioning, HTTPS and appropriate cookie settings, quotas, retention and purge policies, scoped provider credentials, backups, alerting and an independently reviewed data protection plan.
