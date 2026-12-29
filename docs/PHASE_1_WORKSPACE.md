# Phase 1 · A workspace that opens on useful work

[Six-phase roadmap](NEXT_MVP.md) · [Next phase](PHASE_2_CLIENTS.md) · [Workspace guide](WORKSPACE.md)

## User outcome

Open Relay on port 1654 without a tour. Find the last support conversation, inspect a failed generation or check an invoice without knowing the names of 28 screens. A first-time visitor should be able to install examples deliberately, see what they are and preview a task before paying for a model call.

## Implementation status

The private workspace now starts in **Essentials**. Switch to **All tools** to see the 28 destinations, or search with ⌘K / Ctrl+K. The layout preference stays in this browser. When search, a tour or a record opens a less common destination, the selected screen remains visible. The operations workspace retains its own menu.

| Available today | What to expect |
| --- | --- |
| Task context | The task selector under Execution history follows you into Trace explorer. The project screen starts on the selected built-in task unless a link identifies a different one. Reset or clear the filter to see all tasks again. |
| Saved work | Home links to a conversation, verified receipt, API activity or trace intake when records exist. A bookmarked selection can be reopened after pairing with the same workspace. |
| Linked records | Trace explorer shows the saved agent version and any related chat, case, project, client request, pipeline, experiment or dataset it can resolve. From a project, open a trace to return to the exact execution. |
| Connection evidence | Connections separates historical counts and timestamps from active permissions. Developer hub keeps revoked permissions behind **Show revoked**. A historical trace can still be inspected after revocation. |
| First use | The starter and Fielddesk examples require deliberate installation. A fresh profile offers a read-only preview before generation. A failed initial request offers a retry. A refresh preserves existing content in the same view. |
| Review | A failed invoice shows the arithmetic next to the source. Open the handoff, inspect its attempt and compare it with a verified receipt. Scenario studio recalls the most recently saved suite when no draft or explicit collection is selected. |

### Scope and limits

- Home summarizes the last 40 matching executions. Trace explorer lists the latest 250 matching runs and can include a specifically requested older record. AI projects fetches up to 60 recent results for the selected task and can retrieve an older result by ID.
- Task selection filters local project runs. Shared decisions, client requests, documents, the daily Gemini limit and the Agent lab history keep their workspace scope. Application and environment identities are part of Phase 2.
- [Trace links](../apps/projects/related.py) use saved identifiers. Pipeline and experiment associations cover the latest 100 pipeline runs and 50 experiments. When several scorecards reuse a run, the newest is shown. Fielddesk links reference the current queue, which can change after a historical run.
- Opening a screen does not publish, send, approve or run an agent. Scenario studio calculates a local preview from the active case. Saved inputs, review notes and keys do not go into URLs.

## Navigation design

Show nine frequent destinations first in the private workspace. Keep the full directory, keyboard search, deep links and direct links from records. An operator in another workspace keeps the operations navigation. Preserve mobile access and indicate the active destination even when it normally lives in the full directory.

| Frequent destination | First useful content | Next action |
| --- | --- | --- |
| AI workspace | Project choices, recent evidence and work needing a decision | Resume the last record or select a task |
| AI projects | Inspected build, ticket or invoice and its saved runs | Inspect the input or open a previous result |
| Agent chat | Latest available conversation or a saved assistant with an empty composer | Resume explicitly, preview a new question or open a reference |
| Agent studio | Saved instructions, versions, tools and release state | Edit a draft or compare revisions |
| Trace explorer | Recent executions, failures, latency, spend and token totals | Open a specific run or rate an answer |
| Experiments | Most recent scorecard, or a comparison form when there is no history | Inspect a miss or choose a dataset |
| Fielddesk | Stored tickets, invoices, latest checks and receipts | Inspect a held request, create an example or sync files |
| Approvals | Pipeline decisions and local returns with their current state | Review one pending item or inspect a receipt |
| Developer hub | Client activity, grants, trace intake and setup steps | Follow a request or connect another app |

### The rest of the directory

Every row has a reason to exist even when its count is zero. Zero can be correct for an incident column or revoked client. Never add invented reviews, incidents or traffic to fill a chart.

| Destination | Source of truth | How to get useful evidence |
| --- | --- | --- |
| Pipelines | Agent pipeline definitions and execution records | Inspect the last path, or preview a two-agent review |
| Knowledge base | Active documents, indexed passages and matched retrieval snapshots | Open the first available source or import a handbook |
| Flow builder | Versioned incident graphs, case list and applied runs | Choose a case and preview its branches before changing anything |
| Agent lab | Investigation history and allowed LangGraph recipes | Open an earlier investigation or pick a read-only question |
| Build monitor | Allowlisted GitHub Actions attempts, jobs and steps | Open a failed job or configure the repository |
| Datasets | Saved cases and expected labels | Turn a question or invoice into an editable case |
| Control room | Outcome ledger with processing attempts and independent reads | Replay a request and open its evidence |
| Overview | Branch routing, workload and service deadlines | Drill into a branch, owner or overdue case |
| Insights | Outcomes, warnings and proportions | Filter a segment or export the underlying summary |
| All enquiries | All expectations in the workspace | Compare the input, attempt and read-back |
| Assigned to me | Open work for the signed-in operator | Review an assignment or return to all enquiries |
| Needs review | Uncertain, missing, duplicate or mismatched results | Inspect one result or relax a filter |
| Incidents | Open issues by phase, priority, owner and due time | Inspect the actual case and its history |
| Routing rules | Ordered rules and recent matches | Preview the impact on eligible cases |
| Activity log | Actor, action, target and time | Follow a recorded event to its case or trace |
| Scenario studio | Built-in examples and saved regression collections | Capture recent return checks, edit a condition and replay |
| Plugins | Adapter capabilities, configuration and observed probe responses | Choose a destination and check it explicitly |
| Connections | Active source, latest checks and client access paths | Sync Fielddesk or open setup for another integration |
| Team access | Current workspace permissions and client access history | Inspect which client used a permission or how to grant access |

## Implementation map

1. In [Navigation](../frontend/src/Navigation.tsx), separate private shortcuts from the full menu. Persist the display preference locally. Keep every route reachable from [command search](../frontend/src/home/CommandMenu.tsx) or the full list. Tour navigation may reveal all tools temporarily.
2. Use the shared [data hook](../frontend/src/operations/shared.tsx) and [workbench frame](../frontend/src/workbench/shared.tsx) to separate pending, resolved empty, failed and previously loaded states. Preserve the last good view during same-scope refresh. Clear old results when scope changes. Give failed first loads a retry.
3. Extend the [workspace snapshot](../apps/projects/home.py) from the same authorized queries used by the main screens. Return recent IDs, counts and short descriptions. Keep full prompts, source texts and secrets out of the snapshot. Resolve each deep link on its destination with the same permission checks.
4. Add a task selector using `support`, `invoice`, `devops` and `assistant`. Filter the data before applying row limits. Update the history chart and relevant links together. Offer an explicit reset. A shared handbook, daily provider limit, unassigned client or workspace incident board must remain labeled as shared.
5. Connect the last chat, latest run, checked version, case and receipt. Resolve specific targets before defaulting to the newest result. Prevent a previous request from overwriting a newer selection. Label a stale or inaccessible target and provide a way back.
6. Give the new operator one safe path through [the starter](../apps/projects/starter.py) and the four example requests. Read-only screens may offer the action. Opening a tab may never install examples, create a client or execute an agent.

## Display rules

| State | Render | Avoid |
| --- | --- | --- |
| First request in flight | Page heading and a loading status | A claim that no agent or dataset exists |
| Refresh in progress | Existing same-scope content and a small progress indicator | Replacing the editor or moving the active case |
| No records yet | One concrete way to create, connect or preview an item | Random counts and decorative charts |
| Filter excludes all records | Active filter and a reset action | Sending an existing user back through onboarding |
| Connector is unavailable | Last successful check and the missing configuration | Treating an empty response as a working integration |
| Evidence is outdated | Original result, captured timestamp and a deliberate refresh | Silently rerunning Gemini or accepting a stale receipt |

## What to show

- Start with normal navigation. Open a saved chat answer, follow its citation and return to its run. Compare what was retrieved with what the answer actually cited.
- Filter to invoices. Follow a failed arithmetic check through Fielddesk, Approvals and the incident board. Open a successful return to compare the receipt.
- Show a clean workspace with no model key. Install the starter, preview a question, load example requests and capture a replay. No model history appears until a generation actually happens.
- Switch between compact and full navigation. Reload, search with Ctrl+K or ⌘K, use a narrow screen and follow a deep link. Confirm that the same record stays selected.

## Boundary with later work

A task filter is useful for project runs today. The client, environment and service identities in Phase 2 are prerequisites for per-application dashboards. The full metrics, optimizer and new workflow runtime arrive in subsequent phases. Keep those controls out of the navigation until they have working actions.
