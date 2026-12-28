# Working a shift

## Control room

The home screen uses the latest recorded destination read per enquiry. Choose a recent handoff or use the scrubber and arrow buttons. Select a node to open its inspector, then open the case to read the evidence. The two branches of the map show the independent source record and the workflow path converging at verification. Pulses illustrate this path. Playback steps through recorded cases at 1×, 2× or 4×. Its speed is independent of monitoring, which polls every eight seconds while the tab is visible. A snapshot uses its original observation time.

Use **Heatmap** to group by workflow report or branch. Select a nonempty cell to search matching enquiries across the workspace. **Timing** shows age at check or measured adapter latency for up to 48 recent samples. The dashed line marks the five-minute reference. Open a bar to inspect that case. Headline counts cover the workspace, while the feed and heatmap show at most 180 recent enquiries.

**Inject traffic** creates 1–50 synthetic handoffs using healthy, misrouted, outage or mixed fixtures. It applies the active routing rules and writes an activity record. An identical request token cannot add the same batch twice. Only mutable demo and training workspaces support this action. The simulator caps the workspace at 1,500 enquiries. It makes no provider requests. **Reset demo** replaces the current demo workspace, including its review history.

## Incident board

Open **Incidents** and find an enquiry by ID, branch, operator or tag. The four lanes show open, in progress, escalated and snoozed cases. Switch to list view on narrow screens. Use **Export CSV** to take a copy of the filtered cards. The board loads up to 500 open incidents ordered by response deadline. The inbox supports pagination across all enquiries.

- A missing, duplicate, mismatched or unknown outcome opens an incident. A verified read closes it. A later exception starts a new response window. Pending evidence alone cannot close an incident.
- **Acknowledge** records first response. Assignment and snooze leave the response clock running. Snoozed cases return to the open lane when the selected time passes. **Escalate** moves a case to critical priority. Reopening an active case preserves its first acknowledgement.
- Select up to 100 cases to assign, release, acknowledge, escalate, snooze, resume, tag, change priority or add a note. Each selection carries both an incident version and evidence revision. A conflicting update cancels the whole batch. Refresh and review before retrying.
- The board can delegate to another active operator or reviewer. In the enquiry view, a user can claim unassigned work or release their own assignment. Viewers and CSV snapshots cannot edit incidents.

## Routing rules

Choose an outcome and optional exact branch. Set a priority, first-response target in minutes, and optional tag and assignee. Preview lists up to five eligible examples and a count. Publishing applies to future openings. Active rules are evaluated in creation order. The first matching rule with a valid assignee wins. Without a match the target is one hour.

**Apply to eligible cases** is a separate action that updates up to 100 untouched, unassigned cases matching the selected rule. Deadlines are measured from opening time. A paused rule leaves previously routed incidents unchanged.

## Reviews and history

**Approvals** shows the latest 200 proposals with their evidence revision, expiry and review outcome. Reopen a proposal from the queue and inspect the evidence before approving or cancelling. Recovery is limited to unassigned jobs in a supported sandbox. Live workspaces cannot dispatch changes.

**Activity log** searches actions, actors and enquiry IDs across the workspace. Select a case ID to inspect its evidence. The list and CSV export include the latest 300 matching events. Keep exports private. Resetting the sandbox replaces its session data.

## Handoff overview

A new visit starts with a map of the latest workflow attempt and the latest destination outcome for each distinct enquiry. Pick a branch and time window. The period applies to submission time, relative to the snapshot clock for CSVs. Activate a workflow node, destination node or connecting line with the mouse or keyboard to inspect its exact intersection in the inbox. The inbox sidebar counts always represent the whole workspace.

**Silent failures** count reported successes with missing, duplicate or mismatched jobs. **Verified after warnings** counts verified records whose latest attempt timed out or returned an error. Unknown and pending reads remain separate. A successful transport alone is insufficient to classify an outcome. CSV records without workflow events appear as **No report**.

The next-response list shows the first five outstanding response targets. The workload panel groups open work by operator, including unassigned cases. Select a finding to see matching reasons. The printable overview and text shift brief use the active period and branch. Treat the brief as sensitive because it includes case references and assignees.

## Client workspaces and roles

In authenticated mode the server administrator enrolls an existing Django user using `python manage.py enroll USER --source form --name "North desk" --role manager`. Repeat with another unique source to grant a different role for a second workspace. Check the source slug before running the command. An absent slug creates a workspace. Enrolling again updates the user's role and restores suspended access.

The top workspace selector lists only the signed-in user's active memberships. Each browser tab binds its requests and case links to one workspace. A user with multiple memberships must supply the `X-Relay-Workspace` header on API writes. GET requests without it select the earliest active membership. The server checks membership on every request.

| Role | Permissions |
| --- | --- |
| Viewer | Read the workspace, inspect evidence and run synthetic previews |
| Operator | Viewer actions plus triage, routing, investigation, destination probes, rechecks and shared test suites |
| Reviewer | Operator actions plus independent review in a shared training workspace |
| Manager | Operator actions plus granting and suspending access for existing Django users |

Use **Team access** to grant a viewer, operator or reviewer role. No invitation email is sent. Only a server administrator can grant or modify manager roles. Suspending access or switching to viewer releases the member's open assignments, pauses active rules assigned to that user and writes an audit entry. Restoring access preserves the paused state. A disabled Django account needs separate reactivation by the server administrator.

Run `python manage.py test tests.browser_team` after building the frontend to exercise manager controls, tab isolation and sign-out with a disposable database and two workspaces.

## Two-account training

Use authenticated mode with an explicit server secret, the current migrations and two existing Django accounts. The first enrolment creates a shared synthetic workspace and seeds 15 test cases. Later enrolments preserve existing cases and history.

```sh
python manage.py enroll dispatch --training --source practice --name "Training desk" --role operator
python manage.py enroll supervisor --training --source practice --role reviewer
```

1. In one browser profile, sign in as the operator. Choose the training desk, open **No owner** and preview the change. The operator can inspect the proposal and cannot approve it.
2. In a different browser profile, sign in as the reviewer. Select the same workspace, open **Approvals** and check the before and after values. State the reason and approve or cancel.
3. Refresh the operator's view and inspect the timeline. A successful simulated assignment records a new verification revision. The proposal expires in ten minutes. A changed target or revision requires a new preview.

Review requires an active reviewer and a different account ID from the proposer. A manager can add members but cannot approve as a manager. Shared training uses local synthetic records, never the live worker, intake keys or the n8n write path. A shared workspace cannot be converted into a live workspace by enrolling with a different flag. Use separate source slugs.

Run `RELAY_TEST_TEAM=1 bash scripts/check.sh` with Chrome installed. The authenticated tests create a disposable server and database, exercise both accounts in separate browser contexts and verify the saved reviewer ID. The personal demo retains a simulated reviewer for single-person walkthroughs.
