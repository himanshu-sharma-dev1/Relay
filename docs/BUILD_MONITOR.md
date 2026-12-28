# Monitor real GitHub Actions runs

Use **Build monitor** to inspect actual workflow runs. Its data comes from GitHub. A green build says something about a specific workflow attempt. Relay keeps it separate from evidence that a customer's enquiry reached its destination.

## Inspect a public repository

Start the console with `bash scripts/start.sh`. Open **Build monitor → Connect repository**, enter a public repository such as `astral-sh/ruff` and choose **Fetch workflow runs**. This makes a direct, unauthenticated request through Relay's server. A sandbox reset removes these reads along with the sandbox. GitHub can limit anonymous requests. A failed sync leaves the last successful snapshot visible with a warning.

## Run your private profile locally

From a clean checkout on a Mac, run

```bash
uv sync --frozen
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python scripts/live.py --repo OWNER/REPOSITORY --open
```

Set `RELAY_ACTIONS_TOKEN` in your shell using your secret manager before starting the profile. Use a fine-grained token scoped to the selected repositories with Actions read access. Alternatively add `--git` to reuse your existing GitHub Git credential for read-only API calls. This credential may be more powerful. The launcher records the repository allowlist and whether to use Git. It does not write the GitHub token to disk. Use repeated `--repo` arguments for up to eight repositories. Rerun with the full allowlist, omitting `--git`, to switch back to a token from the environment.

The local server binds to [127.0.0.1 on port 1654](http://127.0.0.1:1654) and uses a distinct SQLite database, signing key and session cookie. The private `.relay-personal` directory is ignored by Git. Keep it outside shared folders. Access to this directory is equivalent to operator access. The anonymous console on 8765 cannot select this database. Run the private server only on a trusted, single-user machine.

- Open **Relay Live.command** from Finder to launch or sign in again. The local launcher opens a short-lived link in your default browser. The login page removes the fragment and exchanges it on the same origin. Each sign-in invalidates earlier links. There is no default password. Run `.venv/bin/python scripts/live.py --open` from the repo as an alternative.
- Personal mode creates a non-staff manager for this local workspace. A shared deployment must use regular Django users and workspace membership. Personal pairing is disabled on standard deployments.
- Stop the server with Ctrl+C in the terminal running it. Use `.venv/bin/python scripts/live.py --sync-only` for a single metadata refresh after configuration. The last saved reads remain available.

## Shared deployments

Set `RELAY_DEMO=0`, establish a workspace and users as described in the [runbook](RUNBOOK.md), and configure `RELAY_ACTIONS_SOURCE` to match its source slug, `RELAY_ACTIONS_REPOSITORIES` to a comma-separated allowlist, and `RELAY_ACTIONS_TOKEN` on the server. Run `python manage.py sync_builds --jobs 2` to record up to 50 recent runs and fetch up to two breakdowns for recent failures per repository. Only the exact matching, authenticated workspace and approved repositories receive authenticated GitHub requests. A manager can attach repositories. Operators and reviewers can refresh and annotate them. Viewers can only inspect saved reads. An anonymous or training session uses public reads without credentials.

## Investigate a failure

1. Choose a repository and **Sync runs**. **Auto sync** repeats every two minutes while the tab is visible and no dialog is open. It stops after an error. The last-sync label indicates freshness.
2. Filter by branch, SHA, workflow, event or run number. The chart shows the latest 50 matching attempts. The metrics use up to 100 saved attempts. Pass rate divides successes by all completed attempts, including cancelled runs. Runtime uses start to last update for completed attempts. Queue time measures creation to workflow start and can include earlier attempts on reruns.
3. Select **Failed**, choose a bar or row and use **Read jobs** for the selected attempt. Expand any job for relative step timing. At most 50 jobs and 100 steps per job are captured. The first failure is the first returned failure, which may be a downstream symptom. Open GitHub for the underlying log.
4. Pin a baseline and choose another attempt. A new attempt stays separate when GitHub reports a rerun. Relay can only retain attempts observed during a sync. A missing attempt cannot be inferred from the chart.
5. Record an investigation or resolution note. An outdated note is rejected if the build or review changed. Review states and activity records are local. No GitHub comments, writes, reruns, cancellations or downloads of code, artifacts or logs occur.
6. **Export builds** downloads the filtered attempt list. Treat it as workspace data.

The connector uses the GitHub REST references for [workflow runs](https://docs.github.com/en/rest/actions/workflow-runs) and [workflow jobs](https://docs.github.com/en/rest/actions/workflow-jobs). It retains repository and branch names, SHAs, workflow and job labels, selected step names, timings, results and local review metadata. Avoid secrets in workflow labels. Do not share exports or private screenshots without review.
