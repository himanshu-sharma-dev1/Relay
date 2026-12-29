# Try Relay from a clean workspace

[Home](../README.md) · [Three built-in projects](PROJECTS.md) · [Architecture](RELAY_ONE.md) · [Connect your own app](DEVELOPER.md)

A support team wants to shorten its replies without losing reporting deadlines or routing a billing question to Dispatch. Use Relay to try a new prompt, test the change against cases with known answers and inspect what a client received. The Fielddesk example uses fictional policies and tickets.

## 1. Start the private workspace

Use Python 3.12, uv, Node.js 22.17 or newer and npm. From a checkout on macOS or Linux run

```sh
uv sync --frozen
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python scripts/live.py --open
```

On macOS you can open **Relay Live.command** instead. It installs the project dependencies and builds the console on first use. The launcher opens a single-use login in the default browser. To sign in again, run the launcher again. The paired [AI workspace](http://127.0.0.1:1654/?view=home) binds to IPv4 loopback. Keep the terminal open.

The private sidebar starts with **Essentials**. Select **All tools** for the full directory, including Pipelines, Knowledge base, Connections, Scenario studio and Plugins. On a phone, open the navigation drawer first. Use **Jump to** or ⌘K / Ctrl+K to find a feature. A clean checkout starts with an empty history.

On Home, filter **Execution history** to a task. Select a bar and open the highlighted run below the chart. Use the links under the trace chart to follow the chat, agent version, API request or project result tied to that run. The task selection carries over to Trace explorer. **Reset** on Home or **Clear** in Trace explorer restores the full history. See the [workspace implementation map](PHASE_1_WORKSPACE.md) for limits.

Use **Connections** for saved activity and current permissions. **Developer hub → Clients → Show revoked** reveals retired keys without showing their secret values. Historical requests and app traces remain available even when every key is revoked.

### Present the product using saved evidence

Use **Take a tour** or [open the tour picker](http://127.0.0.1:1654/?view=home&focus=tour) after pairing. Choose a route, then use the step selector or **Next step**. **End tour** returns control to the current page. If you start a draft, save it before moving on. The tour reads existing data and leaves actions to you. An empty profile will show setup steps until you create records.

| Tour | Evidence to show |
| --- | --- |
| Follow a handoff | Inspect a held request, its trace, the review queue and the destination check. A late return can be investigated as an incident. |
| Improve an agent | Show a reference, prompt versions, a conversation, a dataset, scorecard, costs and the last pipeline run. |
| Connect an app | Follow GitHub build metadata, investigation history, API requests, trace spans, integrations and permissions. |
| Explore every screen | 30 stops cover 28 sidebar entries, including all three inbox filters and additional views of traces and client requests. |

## 2. Inspect a workflow for free

Choose **Install sample project** on the home screen of an empty Agent studio. The installer adds the following local records in one transaction. It makes no model calls, generates no scores, creates no API keys and publishes nothing.

| What appears | What to inspect |
| --- | --- |
| Knowledge base → Fielddesk handbook | Search for `damaged parcel` and read the policy reference |
| Agent studio → Fielddesk copilot | Compare v1 and v2. The second asks for an immediate action, deadline and explicit team |
| Agent studio → Policy reviewer | Check how the reviewer uses the first agent's output and the original question |
| Datasets → Fielddesk routing | Two labeled cases require the right team and a specific word |
| Pipelines → Draft and check a parcel reply | The first step pauses for human approval. The final step expects `verdict` to equal `ALLOW` |

The installer opens **Agent chat** with v2 and a sample question. Choose **Preview message** to see the source passages. In **Experiments** inspect the matrix without starting it. Both previews work without a Gemini key. Already have agents? Use the [build guide](BUILD.md) to assemble your own example. The installer leaves existing agents alone.

### Try an invoice without a key

Go to **Fielddesk → Load four examples**. This adds two fictional tickets and two invoices without replacing existing files or generating answers. Select `sample-4` and choose **Make test case**. Inspect the text and suggested labels. The printed total is 27,500 cents. The subtotal plus tax is 22,500 cents, so **Hold for review** is the expected outcome.

Choose **Save dataset → Test this dataset**. If you have no invoice agent, choose **Create matching agent → Save agent → Test on this dataset**. Inspect the one-case matrix. Stop before **Run experiment** to keep the entire exercise offline. The matrix preview has no score until an actual response is available.

## 3. Try hosted inference

Open **Agent lab → Set up Gemini** to validate a key. Use approved inputs only. The validation itself contacts Google. Relay stores the key in the private profile. [Model selection and pricing](OBSERVE.md) describe estimates. No local inference runs.

| Action | What to do | Maximum calls with the supplied settings |
| --- | --- | ---: |
| Answer a ticket | Pick Fielddesk copilot v2. Preview and send “My parcel arrived damaged yesterday. What should I provide?” | 1 |
| Follow up | Ask “How many days do I have to report this damage?” Inspect that the previous exchange appears in the preview. | 1 |
| Compare versions | In **Agent studio → Compare**, select v1 then v2. Choose **Test these versions**, the Fielddesk routing dataset, **Inspect matrix**, then **Run experiment**. | 4 |
| Try a review | In **Pipelines**, open the installed workflow. Paste the first question. Inspect and run. Review the draft and either reject or approve it. Choose **Continue pipeline** to proceed. | 2 |

The examples above use up to eight calls plus key validation. An optional judge consumes another request for each successful generation it scores. Check the counter before running a batch. A failed provider attempt can consume a reservation. The private default is 40 daily reservations across tools.

A grounded reply should ask for a photo and order ID, give the five-day reporting window and route to Dispatch. Verify the answer against the source yourself. A valid reference proves that the cited passage was available. It does not certify every sentence. Select **Make test case** to turn a question into an independently labeled example. Supply enough wording for the case to stand alone without chat history.

### Check a citation without another model call

Expand a reference below a chat answer or in a saved output, then choose **Open D… in Knowledge base**. The highlighted passage is the one provided to that run. **Retrieval history** shows the runs in your last 100 that included a matching passage. Use **Cited** to find answers that named a matching reference, or **Uncited** to see where an agent received the source without citing it. **Needs review** filters by the run’s checks. It can include an answer that cited the right document but failed a different check.

Select a passage ID to see its wording or **Trace #…** to inspect the run. You can also start from **AI workspace → Take a tour → Improve an agent**. When available, the tour opens the source cited in the latest active chat and the agent version used in that chat.

![A synthetic Dispatch guide passage and the agent runs that cited it](images/source-history.png)

## 4. Decide whether to release

Follow the generated run into **Trace explorer**. Inspect the stages, usage, model, cost and checks, then record feedback. **Experiments** reopens the latest saved scorecard. **New experiment** opens a blank comparison. Inspect each miss, including cases where the agent passed schema checks but gave the wrong team. Expand **Review limits**, set minimum matches, maximum p95 latency and maximum estimated candidate spend, and choose **Check release**.

A passing result enables a separate, explicit publication action when the tested version is eligible. Review which keys would stop working or become active. Publication only changes the active version in this local workspace. The [evaluation guide](EVALUATE.md) covers release criteria and the offline report command. Two training cases establish that the path works. Use a separate held-out set for a quality claim.

## 5. Connect an app or inspect the outcome

- **Developer hub** issues separate local invocation and trace keys. Try [Python, Node.js, LangChain, OpenTelemetry, MCP or manual n8n](DEVELOPER.md). Use a stable request ID. Open **Client requests** to inspect the result and go to the exact trace. **App traces** shows timings reported by external code.
- **Fielddesk** queues a plain-text ticket or invoice. Inspect, process and explicitly return a checked draft. Use the [standalone client](../examples/fielddesk/desk.py) to verify the file independently. No customer is contacted and no funds move.
- **Build monitor** can read real GitHub Actions attempts after you allowlist a repository. [DevOps Copilot](PROJECTS.md) uses job and step outcomes. The original scripts and logs stay outside its input.
- The [separate n8n lab](RUNBOOK.md) on port 8765 tests lost responses, partial delivery and recovery with a CRM simulator. It has a separate data store and no personal agent keys.

For a model-free regression test, choose **Scenario studio → Capture returns** to replay recent Fielddesk decisions using synthetic IDs. Inspect the expected outcomes, change an age or read condition, and run the suite again. [Scenario studio](STUDIO.md) explains what was copied into the cases.

## 6. Understand what is stored

The private SQLite database, key files and optional Fielddesk documents live in the ignored `.relay-personal` directory. Saved prompts, template values, chat questions and answers, retrieved passages, pipeline inputs, labeled cases and output reports may contain business information. Treat exported files and screenshots accordingly. Archiving a source excludes it from new searches. Earlier evidence remains in history. Stop the local server with Ctrl+C when finished.
