import ConnectionChecks from "./ConnectionChecks";
import Sync from "./fielddesk/Sync";
import WorkflowLab from "./WorkflowLab";
import { RequestState, useData } from "./operations/shared";
import { useState } from "react";
import {
  Cable,
  GitPullRequestArrow,
  Activity,
  PlugZap,
  ArrowUpRight,
  Database,
  Workflow,
  FileText,
  Download,
  Cpu,
  ArrowRight,
  ChevronRight,
  RefreshCw,
  LockKeyhole,
  Copy,
  Check,
} from "lucide-react";
import {
  issues,
  labels,
  outcomes,
  stamp,
  download,
  type Workspace,
  type Status,
} from "./api";
import type { Desk } from "./useInbox";
import { Tag } from "./Identity";

type Props = { data: Workspace; desk: Desk };
function Insights({ data, desk }: Props) {
  const { counts: c, enquiries: total } = data;
  const rate = (n: number) =>
    total ? Math.round((n * 100) / total) + "%" : "—";
  const drill = (s: Status) => desk.go("inbox", { status: s });
  return (
    <>
      <div className="page-heading between">
        <div>
          <small>ALL TIME · {data.workspace}</small>
          <h2>Handoff outcomes</h2>
        </div>
        <button
          onClick={() =>
            download("relay-summary.json", {
              asOf: data.snapshotAt || data.checkedAt,
              from: data.firstSubmission,
              to: data.lastSubmission,
              outcomes: c,
              recoveries: data.recoveries,
              transportWarnings: data.warnings,
              mode: data.role,
            })
          }
        >
          <Download />
          Export summary
        </button>
      </div>
      <section className="chart">
        <div className="between">
          <div>
            <div className="big">{total}</div>
            <p>Distinct enquiries</p>
          </div>
          <div className="period">
            {stamp(data.firstSubmission)} – {stamp(data.lastSubmission)}
            <small>By submission time</small>
          </div>
        </div>
        <div className="segments">
          {outcomes.map(
            (s) =>
              c[s] > 0 && (
                <button
                  key={s}
                  className={s}
                  style={{ flex: c[s] }}
                  onClick={() => drill(s)}
                  title={labels[s] + " " + c[s]}
                  aria-label={"Filter " + labels[s]}
                />
              ),
          )}
        </div>
        <div className="legend">
          {outcomes.map((s) => (
            <button key={s} onClick={() => drill(s)}>
              <Tag status={s} />
              <div>
                <strong>{c[s]}</strong>
                <small>{rate(c[s])}</small>
              </div>
            </button>
          ))}
        </div>
      </section>
      <div className="measures">
        <div>
          <small>Needs review</small>
          <strong>{data.review}</strong>
          <p>Missing, duplicate or mismatched</p>
        </div>
        <div>
          <small>Transport warnings</small>
          <strong>{data.warnings}</strong>
          <p>Verified despite an error or timeout</p>
        </div>
        <div>
          <small>Verified recoveries</small>
          <strong>{data.recoveries}</strong>
          <p>Approved changes with read-back</p>
        </div>
      </div>
      <section className="branches">
        <h3>By branch</h3>
        {data.branches.map((b) => (
          <button
            key={b.name}
            onClick={() => desk.go("inbox", { branch: b.name })}
          >
            <strong>{b.name}</strong>
            <span className="segments">
              {outcomes.map(
                (s) =>
                  b[s] > 0 && (
                    <i className={s} key={s} style={{ flex: b[s] }} />
                  ),
              )}
            </span>
            <span>
              {b.verified} of {b.total} verified
            </span>
            <ChevronRight />
          </button>
        ))}
        {!total && (
          <p>No submissions yet. Check Connections to set up signed intake.</p>
        )}
      </section>
      <p className="hint">
        One latest decision per recorded enquiry.{" "}
        {data.role === "demo" || data.training
          ? "These are synthetic examples."
          : data.role === "snapshot"
            ? "Coverage relies on the completeness of your exports."
            : "Coverage of submissions outside Relay is unknown."}
      </p>
    </>
  );
}

function SavedActivity({ data, desk }: Props) {
  const evidence = data.evidence;
  if (!evidence) return null;
  const { keys, builds, requests, traces, runs } = evidence;
  const access = (count: number) =>
    count === 0
      ? "No active keys"
      : count === 1
        ? "1 active key"
        : count + " active keys";
  const items = [
    [
      GitPullRequestArrow,
      data.examples ? "Practice builds" : "GitHub Actions",
      builds,
      "attempt",
      builds.latest ? "Synced " + stamp(builds.latest) : "Open Build monitor",
      () => desk.go("builds"),
    ],
    [
      Cpu,
      data.examples ? "Example AI" : "Gemini",
      runs,
      "run",
      data.examples
        ? "Scripted replies"
        : evidence.configured
          ? evidence.provider + " · configured"
          : "Key required",
      () => {
        desk.selectTask("");
        desk.go("traces");
      },
    ],
    [
      PlugZap,
      "Agent API",
      requests,
      "request",
      access(keys.invoke),
      () =>
        desk.jump(
          "developer",
          requests.total ? "requests" : "guide-Python SDK",
        ),
    ],
    [
      Activity,
      "Trace intake",
      traces,
      "trace",
      access(keys.ingest),
      () =>
        desk.jump("developer", traces.total ? "spans" : "guide-OpenTelemetry"),
    ],
  ] as const;
  return (
    <section
      className="saved-activity"
      aria-label="Workspace connections and activity"
    >
      {items.map(([Icon, name, records, kind, status, open]) => (
        <button key={name} onClick={open}>
          <span>
            <Icon /> {name}
            <ArrowUpRight />
          </span>
          <b>
            {records.total} {kind}
            {records.total === 1 ? "" : "s"}
          </b>
          <small>{status}</small>
          {kind !== "attempt" && records.latest && (
            <small>Last recorded {stamp(records.latest)}</small>
          )}
        </button>
      ))}
    </section>
  );
}

function Connections({ data: d, desk }: Props) {
  const [copied, copy] = useState(false);
  const url =
    location.origin +
    "/api/v1/events/" +
    encodeURIComponent(d.source || "form");
  const demo = d.role === "demo" || d.training,
    snapshot = d.role === "snapshot",
    live = !demo && !snapshot;
  const local = live && d.personal && d.connection === "Fielddesk";
  const lastIssue = d.lastIssue && issues[d.lastIssue];
  return (
    <>
      <div className="page-heading between">
        <div>
          <small>
            {d.workspace} ·{" "}
            {demo ? "SANDBOX" : snapshot ? "HISTORICAL" : "INTEGRATION"}
          </small>
          <h2>Connections</h2>
        </div>
        {local ? (
          <div className="inline">
            <Sync desk={desk} />
          </div>
        ) : (
          <button onClick={() => desk.load()}>
            <RefreshCw />
            Refresh status
          </button>
        )}
      </div>
      <SavedActivity data={d} desk={desk} />
      {d.personal && <ConnectionChecks desk={desk} />}
      <section className="connection-path">
        <div>
          <FileText />
          <h3>
            {local
              ? "Local requests"
              : snapshot
                ? "Enquiry CSV"
                : demo
                  ? "Sample form"
                  : "Signed intake"}
          </h3>
          <small>{d.enquiries} enquiries</small>
        </div>
        <ArrowRight />
        <div>
          <Workflow />
          <h3>{local ? "AI checks" : snapshot ? "No events" : "Workflow"}</h3>
          <small>{d.deliveries.size} attempts</small>
        </div>
        <ArrowRight />
        <div>
          <Database />
          <h3>{d.connection}</h3>
          <small>{d.checks} reads</small>
        </div>
      </section>
      {d.labEnabled && <WorkflowLab desk={desk} />}
      <div className="panels">
        <section>
          <h3>
            <FileText />
            Source ledger
          </h3>
          <dl>
            <dt>Intake</dt>
            <dd>
              {local
                ? "Fielddesk files"
                : demo
                  ? "Simulated"
                  : snapshot
                    ? "Historical"
                    : d.intakeConfigured
                      ? "Signing key configured"
                      : "Key required"}
            </dd>
            <dt>Last submission</dt>
            <dd>{stamp(d.lastSubmission)}</dd>
            <dt>Last attempt</dt>
            <dd>{stamp(d.deliveries.last)}</dd>
            <dt>Quarantined</dt>
            <dd>{d.conflicts}</dd>
          </dl>
          {local ? (
            <button onClick={() => desk.go("fielddesk")}>
              Inspect requests
              <ArrowUpRight />
            </button>
          ) : live ? (
            <button
              className="copy"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  copy(true);
                } catch {
                  window.prompt("Copy address", url);
                }
              }}
            >
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied intake URL" : "Copy intake URL"}
            </button>
          ) : (
            <p>
              {snapshot
                ? "Based on two uploaded exports. No external requests."
                : "Sample data is isolated to this browser session."}
            </p>
          )}
        </section>
        <section>
          <h3>
            <Database />
            Destination reads
          </h3>
          <dl>
            <dt>Connector</dt>
            <dd>{d.connection}</dd>
            <dt>Latest read</dt>
            <dd>{stamp(d.lastCheck)}</dd>
            <dt>Last complete</dt>
            <dd>{stamp(d.lastSuccess)}</dd>
            <dt>Duration</dt>
            <dd>{d.readMs != null ? d.readMs + " ms" : "Not measured"}</dd>
          </dl>
          <p>
            {lastIssue ||
              (!d.lastCheck
                ? "No check has run yet."
                : demo
                  ? "Only fixture records can change."
                  : snapshot
                    ? "Freshness is measured at the export time."
                    : "Read only. Recheck a case from its detail view.")}
          </p>
        </section>
        <section>
          <h3>
            <Cable />
            Verification queue
          </h3>
          <dl>
            <dt>Due now</dt>
            <dd>{d.due.size}</dd>
            <dt>Earliest due</dt>
            <dd>{stamp(d.due.oldest)}</dd>
            <dt>Deadline</dt>
            <dd>5 minutes</dd>
          </dl>
          <p>
            {local
              ? "Sync Fielddesk to read new requests and recheck overdue returns. Processing and returning a draft also trigger a check."
              : live
                ? "The worker checks due records. Check the scheduler if overdue work grows."
                : "Scheduled checks are disabled in this workspace."}
          </p>
        </section>
        <section>
          <h3>
            <Cpu />
            Investigation
          </h3>
          <dl>
            <dt>Configured mode</dt>
            <dd>{d.intelligence}</dd>
            <dt>Incident reports saved</dt>
            <dd>{d.reports}</dd>
            <dt>Write access</dt>
            <dd>None</dd>
          </dl>
          <p>
            Facts and the next safe check remain available when a hosted model
            fails.
          </p>
        </section>
      </div>
      {local && (
        <section className="guide">
          <h3>
            <Cable />
            Follow a local return
          </h3>
          <p>
            Submit a ticket or invoice, inspect the model input, then return a
            checked draft. The monitor reads the client’s file independently. A
            late or blocked return stays visible for investigation.
          </p>
          <div className="toolbar">
            <button onClick={() => desk.go("approvals")}>
              Review returns
              <ArrowUpRight />
            </button>
            <button onClick={() => desk.go("plugins")}>
              Test a reader
              <ArrowUpRight />
            </button>
            <button onClick={() => desk.go("developer")}>
              Connect an app
              <ArrowUpRight />
            </button>
          </div>
        </section>
      )}
      <section className="guide">
        <h3>
          <LockKeyhole />
          Set up live verification
        </h3>
        <p>
          Use a separate authenticated deployment for signed submissions and
          read-only destination checks. Keep credentials on the server.
        </p>
        <details>
          <summary>1 · Record the enquiry first</summary>
          <p>
            Write an independent source event before calling your automation.
            Sign the timestamp and exact payload with the source key. Never put
            this key in a public form.
          </p>
        </details>
        <details>
          <summary>2 · Send the same ID through n8n, Make or Zapier</summary>
          <p>
            Carry the enquiry ID into the destination record. For workflow
            callbacks, keep that ID and give each attempt a distinct event ID.
          </p>
        </details>
        <details>
          <summary>3 · Verify the destination</summary>
          <p>
            Configure read access to a CRM. For HubSpot, map the external ID and
            branch to <code>relay_enquiry_id</code> and{" "}
            <code>relay_branch</code>. Start a worker and scheduler. Confirm the
            last complete read above.
          </p>
        </details>
        <details>
          <summary>4 · Use a Google Sheets job register</summary>
          <p>
            Give a dedicated service account read access to a Jobs tab with the
            same four columns as the CRM template. Set the source, spreadsheet
            ID and credential file on the server. Run{" "}
            <code>python manage.py probe form TEST-ID</code> for a known enquiry
            before relying on the result.
          </p>
        </details>
        <details>
          <summary>5 · Enable Gemini investigations</summary>
          <p>
            From your checkout, run{" "}
            <code>python manage.py configure_gemini --save</code> with the
            virtual environment active. Relay tests one synthetic question
            before saving the key outside Git. Restart the server. Hosted
            investigations use sandbox cases by default.
          </p>
        </details>
        <a
          href="https://github.com/himanshu-sharma-dev1/Relay/blob/main/docs/RUNBOOK.md"
          target="_blank"
          rel="noreferrer"
        >
          Setup runbook <ArrowUpRight />
        </a>
      </section>
    </>
  );
}
export default function WorkspacePage({ desk }: { desk: Desk }) {
  const details = desk.view === "connections" && desk.box?.personal;
  const { data, error } = useData<Workspace>(
    details ? "workspace?evidence=1" : "workspace",
    desk,
  );
  return (
    <div className="workspace-page">
      <div className="bound">
        {data && error && <p role="alert">{error}</p>}
        {data ? (
          desk.view === "insights" ? (
            <Insights desk={desk} data={data} />
          ) : (
            <Connections desk={desk} data={data} />
          )
        ) : (
          <RequestState
            title="workspace"
            error={error}
            retry={() => desk.load()}
          />
        )}
      </div>
    </div>
  );
}
