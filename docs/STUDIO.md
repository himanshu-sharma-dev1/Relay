# Scenario studio

Use the same decision rules in the console, command line and live verification worker. The studio uses synthetic evidence only. A preview or suite run performs no connector calls, model calls or CRM writes.

## Try a boundary case

1. Open **Scenario studio**. Choose **No owner** in the preset dropdown.
2. Set **Age in seconds** to 299. The result is pending. Click **5 min deadline**. The result changes to mismatch.
3. Fill the job owner. The outcome becomes verified and the expected mismatch now fails. Turning off **Fresh read** makes the outcome unknown.
4. Select **Run suite**. Open the failing row, fix the evidence or expected outcome, and run again. Adjusting a workflow attempt alone should leave the decision unchanged.
5. In demo mode, **Save to inbox** materializes a new isolated case. It uses a new reference, runs local routing rules and retains the synthetic snapshot. Retrying the same request token cannot create the same case twice. The action is disabled for all live and CSV workspaces.

## Replay Fielddesk outcomes

Open **Fielddesk** in the private workspace and sync the requests. Go to **Scenario studio → Capture returns**. Relay builds a draft from up to 30 recent Fielddesk observations, one per request. It keeps the project, check completeness, freshness, ownership state and recorded verdict. The workflow attempt is the latest one on file. No request text, source IDs, run IDs, timestamps or operator names are copied. A captured case represents an observation just before the deadline (299 seconds) or at the deadline (300 seconds).

Inspect the expected outcomes before saving. They describe previous decisions. A passing replay shows that the current rules agree with those decisions. It does not establish that a draft was correct or that the client still has it. A new Fielddesk sync performs that independent check.

For a quick regression, open a captured missing case, change the age to 299 and run the suite. Pending now differs from the expected missing outcome. Return to 300 seconds and rerun. Save a named collection or export the cases for the CLI. Capture and replay read saved evidence and never approve a draft.

## Share a suite

Use **Duplicate** and edit the new scenario to build variants. Give each scenario a unique name. A suite contains 1 to 30 scenarios and a scenario accepts up to 12 jobs. The clock slider covers ten minutes. The numeric field accepts up to seven days. The fixed business deadline is 300 seconds.

- **Save suite** persists test cases for this workspace. The original examples are immutable. Workspace operators and reviewers may update a saved suite or save a copy. Updates require the current revision. Another user's edit will cause a conflict.
- **Export JSON** downloads the current draft, including inputs and expectations. Keep these files synthetic. Import validates a JSON file up to 120 KB before replacing the active draft. Export results as CSV to record a comparison. The timer covers only the decision functions.
- Drafts stay in memory as you navigate within this tab. Save or export before refreshing or switching data. Resetting a demo replaces its cases and saved suites.

## Run in CI

```sh
python manage.py replay
python manage.py replay --file relay-scenarios.json --json
```

The command prints expected and actual outcomes and exits nonzero on a mismatch or invalid input. Start with [the versioned examples](../examples/lead_cases.json). Each job needs a job ID, an enquiry ID, a branch and an owner field. A null owner is allowed. Keep repeated observations for testing duplicate reads. Conflicting versions of the same job produce an unknown outcome.
