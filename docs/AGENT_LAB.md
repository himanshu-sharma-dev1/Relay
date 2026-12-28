# Investigations with evidence

**Ask Relay** opens a drawer on the current page. Use ⌘J on Mac or Ctrl+J elsewhere. The selected case or build appears as a removable chip. **Open Agent lab** keeps the investigation and makes the recipe list and previous traces visible.

## Try these investigations

| Question | First read | Follow-up |
| --- | --- | --- |
| Which workflow successes actually failed? | Workflow reports joined to destination verdicts | Compare branches and response deadlines |
| Is it safe to retry ENQ-1052? | Case reference and observed outcome | Check retry risk and attempts |
| What happened to ENQ-1052? | Source request and verified verdict | Inspect attempts, prior revisions or the next safe check |
| Which branch has the most issues? | Confirmed discrepancies per branch with sample sizes | Look for silent failures and uncertain evidence |
| Who is overdue? | Unacknowledged incidents past the response target | Check current workload |
| Why did build #14 fail? | A selected GitHub Actions attempt | Inspect saved jobs and compare a passing attempt |
| Which builds failed? | Failure count and unreviewed attempts | Examine job evidence and durations |

Enquiry references in this example come from **Reset demo**. Build numbers depend on the connected repository. [Connect a repository](BUILD_MONITOR.md) and select **Read jobs** before asking about a specific failed step. The assistant uses the stored job breakdown. It cannot infer a root cause from an error label. Select an evidence link to return to the record.

## What runs

[LangGraph](https://docs.langchain.com/oss/python/langgraph/workflows-agents) executes a bounded graph in Django. LangChain Core wraps the read-only tools. Each tool binds to the caller's workspace and selected record on the server. Dispatch and reliability investigations use the same runtime.

1. Route a question using supported intents and explicit references. The picker selects an exact investigation. Free text uses keywords and falls back to the shift or build summary.
2. Read primary evidence. A case comes from the latest observed destination state. Build evidence comes from the authorized monitor. No tool accepts a URL, key, shell expression or SQL.
3. **Guided** uses that investigation's default checks. **Gemini** can choose one or two follow-up tools from an allowlist and ask one short diagnostic question. The retry guard remains mandatory for safety questions. The hosted choice is opt-in.
4. Run the selected checks locally. Format all facts and source links from tool output. On auth, rate limit, validation or network failure the graph uses guided checks and labels the fallback.
5. Save a trace by workspace and operator. The history tab lists the latest 30. Viewers and imported CSV sessions get transient results only. Exporting a trace includes its case references and selected evidence. Treat exports as private workspace data.

**Execution trace** shows the tool names, durations and reported token use. The displayed time includes orchestration. The graph does not persist raw chat text or transmit it to the planner. LangSmith tracing is disabled for this graph. Only the current task type, aggregate counts, selected fixed flags and allowed tool descriptions go to Google. A provider returning a valid question cannot change evidence, create a job, approve a plan or send a message.

## Enable hosted Gemini

The private profile offers **Agent lab → Set up Gemini** for its local manager. A short synthetic validation runs first. A rejected key leaves the prior key intact. The validated key stays in the ignored, owner-only file `.relay-personal/gemini.key`. It is separate from the public demo.

For a shared checkout, run a hidden prompt from the repository root.

```bash
.venv/bin/python manage.py configure_gemini --save
```

Restart Relay. For deployments, provide `RELAY_GEMINI_KEY` using a server secret manager. Set `RELAY_GEMINI_MODEL` for a supported model. Set `RELAY_AI_REDACTED=1` explicitly to allow the redacted path for authenticated integration workspaces. Demo and training workspaces use synthetic records. The deployment-wide default limit is 40 model reservations per UTC day. Failed calls consume a reservation. An investigation makes at most one planning call. No local model is downloaded or started.

For an existing project key list, use a private JSON file containing an array of strings or objects with a `key` field. This is a setup-time check. Relay skips repeated entries, advances only on credential rejection and stores only the first validated key when `--save` is present. Rate limits, unsupported responses or network errors stop the check.

```bash
.venv/bin/python manage.py configure_gemini --pool /path/to/private-gemini-keys.json --save
```

Google's [Gemini API key guide](https://aistudio.google.com/docs/api-key) explains key types and service account association. A project credential must be active and allowed to call the chosen model. Never paste a key into chat, Git, a screenshot or a workflow definition.

## Verify

Run `python manage.py test tests.test_agents tests.test_investigations tests.test_personal`. These tests exercise the graph, scope checks, model validation, rate limits, local pairing and key setup using synthetic inputs and mock provider responses. They do not establish live Gemini availability. In a running workspace, a hosted success must show **Gemini planner** and a validated question. A guided result or an explicit fallback does not demonstrate hosted generation.
