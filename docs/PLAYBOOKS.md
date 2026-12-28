# Flow builder

Use this when a repeatable triage decision needs to be understandable, testable and reversible before it changes the board. A flow is a finite decision graph. An operator selects an enquiry, inspects its path and can approve local incident changes. No flow sends a message, calls an arbitrary URL, edits an external record or runs user code.

## First review

1. Start the [local preview](RUNBOOK.md) and open **Flow builder**. The initial template checks whether an apparently successful workflow has a missing, mismatched or duplicate outcome.
2. Choose **Rehearse 15 enquiries** in a fresh sandbox. Five cases take the escalation path. The remaining ten go to a recommendation. The two branches reunite at Finish. The badges show visits and the lines show traversals. Select a segment in the coverage strip to filter the case list by visited step.
3. Select ENQ-1052. Choose **Preview path** and inspect the branch. Confirm the workflow reported success even though the destination owner was missing. Preview ENQ-1040 to exercise the other path.
4. Select the branch on the canvas, then **Insert after this node**. On Yes, insert **Add tag** and enter Dispatch. Rename and save. Drag a node, save again, and reopen an earlier version under **Saved**. Older versions open as drafts. Saving appends a version, preserving the history.
5. Compare a new draft with the saved flow. Try changing the tag only. The action count stays the same. The result marks a difference because the proposed value changed. Export the filtered comparison to CSV.
6. Return to ENQ-1052 for a fresh preview. **Review changes** lists the exact operations. Cancel to keep the board unchanged. Approve to write the tag and escalation in a transaction. Look at **Incidents**, **Activity log** and **Flow builder → Runs**. A recorded run contains the graph and its step results, even if the editable definition changes later.

## Editing and transport

- Start with one of five example policies or **New flow**. A draft lives in this browser tab and survives navigation within the workspace. Save or export it before switching workspaces, resetting or closing the tab.
- Drag the connection handles, or select a node and choose a destination for each output from the panel. Enter or Space opens a focused node. Choose Node with no selection to list the steps. Use Ctrl/Cmd+Z or Shift+Ctrl/Cmd+Z for canvas undo and redo. Text fields retain their native keyboard behavior. Escape closes the step picker or exits the expanded canvas.
- **Arrange nodes** lays out connected steps. **Fit flow** restores the viewport. Use the minimap on desktop. Disconnected nodes, loops, duplicate outputs, invalid fields and missing exits block preview and save.
- **Export flow** writes the definition in `relay.flow/1` JSON. The file contains all configured node values, including operator names and authored notes. Share sanitized copies only. Import always opens a separate draft. Runs, workspace IDs, session data and approval tickets are excluded.
- Import a single n8n or Langflow export for a read-only structural preview. Try [the n8n example](../examples/n8n.json). The browser reads types, positions and connections, maps component identifiers to temporary IDs and excludes provider settings, prompts, credentials and code from the view. External graphs stay in memory and have no execution or save controls. Component types are visible. Keep private workflows on trusted devices. Up to 80 external nodes, 160 distinct links and a 1 MiB file are supported. To execute the separate n8n sample use the lab launcher.

## Contract

| Element | Behavior |
| --- | --- |
| Start, Finish | One start, one or more terminal nodes. Every node must be reachable and every path must terminate. |
| Branch | Compare a normalized outcome, attempt, requested branch, priority, presence of an open incident, lack of owner, response deadline or silent failure. Each comparison has Yes and No outputs. |
| Evidence, Suggest a check | Show the current reason or a recommendation from verification rules. Both are read-only. |
| Local actions | Assign an eligible operator, set priority or tag, add a note, acknowledge, escalate, snooze or reopen the queue entry for an open incident. A missing incident, observation or eligible assignee blocks the entire path. |
| Limits | 2–32 nodes, 1–62 connections, one destination per output. The API validates the graph independently of the browser. |
| Access | All roles can inspect and preview scoped evidence. Viewers and historical snapshots cannot save or run flows. The demo operates in its isolated session. |
| Rehearsal | Up to the latest 200 enquiries matching the ID search. The server samples observations and attempts in bounded queries. A saved version and draft evaluate against the same in-memory records and timestamp. Differences compare the ordered local actions and their values, including blocked status. Layout changes alone are ignored. |
| Run | A writable, single-case preview yields a signed ticket. It expires in five minutes and binds the actor, workspace, enquiry, graph, evidence and proposed effects. The server checks current state again under lock. An expired or stale review requires a new preview. Repeated submission of the same valid ticket returns its original receipt. |

The batch result is descriptive. No batch approval exists. A case selected from the report requires a fresh single-case review. A flow can change local triage state. The evidence verdict still requires a destination read. Sandbox CRM assignment has its own approval and read-back process.

## API and checks

The session-scoped endpoint is `/api/v1/flows`. GET returns the library, operators, recent cases and latest 50 runs. Query by `id` and optional `version` for a definition, `run` for the recorded trace, or `q` to filter cases. Authenticated writes require the same workspace and CSRF headers as the rest of the console. POST a name and graph plus an operation.

| Operation | Additional fields | Result |
| --- | --- | --- |
| save | An existing ID and current head version for an edit | Latest identity and version. Concurrent edits return 409. |
| rehearse | Optional q, optional baseline with id and version | Per-case path and effects, step visits, branch counts, coverage and truncation. Never returns an approval ticket. |
| preview | case | Trace, revision and eligibility to apply. |
| run | case, ticket | Execution ID, number of effects and revision. |

Run `python manage.py test tests.test_flows` and `npm --prefix frontend test` against a fresh preview. Tests cover cross-workspace access, stale and repeated submissions, bounded queries, action-value comparisons, immutable execution history, graph editing, external previews and actual board state after approval.
