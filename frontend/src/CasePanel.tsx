import { useState, useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardCheck,
  Download,
  FileSearch,
  GitBranch,
  History,
  RefreshCw,
  UserPlus,
  Database,
  Inbox,
} from "lucide-react";
import {
  api,
  clock,
  title,
  review,
  type Row,
  type Detail,
  type Report,
} from "./api";

function exportCase(row: Row, detail: Detail, report?: Report) {
  const file = new Blob(
    [
      JSON.stringify(
        {
          reference: row.key,
          status: row.status,
          revision: detail.revision,
          verification: detail.observations,
          investigation: report?.next,
        },
        null,
        2,
      ),
    ],
    { type: "application/json" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = "relay-" + row.key + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function CasePanel({
  row,
  d,
  role,
  refresh,
  back,
}: {
  row: Row;
  d: Detail;
  role: string;
  refresh: () => Promise<void>;
  back: () => void;
}) {
  const [tab, setTab] = useState("Evidence"),
    [report, setReport] = useState<Report>(),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [reason, setReason] = useState("");
  const attempt = d.attempts.at(-1);
  const demo = role === "demo";
  useEffect(() => {
    setReport(d.report ?? undefined);
    setReason("");
  }, [d.revision, d.report]);
  async function act(name: string, scenario?: string) {
    setBusy(name);
    setError("");
    try {
      const answer = await api<Report>("incidents/" + row.id + "/" + name, {
        revision: d.revision,
        scenario,
        plan: d.plan?.id,
        reason,
      });
      if (name === "simulate") setTab("Evidence");
      if (name === "investigate") {
        setReport(answer);
        setTab("Investigation");
      }
      if (name === "approve" || name === "cancel") setTab("Timeline");
      await refresh();
    } catch (e) {
      setError(String(e));
      await refresh();
    } finally {
      setBusy("");
    }
  }
  const jobs = [...new Map(d.jobs.map((j) => [j.job_id, j])).values()];
  const canAct = role !== "viewer" && !!d.revision;
  return (
    <article className="case">
      <button className="back" onClick={back}>
        <ArrowLeft /> All enquiries
      </button>
      <div className="between">
        <div className="inline">
          <code>{row.key}</code>
          <span className={"tag " + row.status}>{title(row.status)}</span>
        </div>
        <button
          className="icon"
          aria-label="Export report"
          title="Export report"
          onClick={() => exportCase(row, d, report)}
        >
          <Download />
        </button>
      </div>
      <h2>
        {row.scenario ? title(row.scenario) : title(row.branch) + " enquiry"}
      </h2>
      <p className="reason">{row.reason}</p>
      <section className="flow">
        {[
          [Inbox, "Source", title(row.branch)],
          [GitBranch, "Automation", title(attempt?.attempt || "Unknown")],
          [
            Database,
            "CRM",
            d.complete && d.fresh
              ? jobs.length + " job" + (jobs.length === 1 ? "" : "s")
              : "Unknown",
          ],
        ].map(([Icon, label, value]: any, i) => (
          <div key={label}>
            <i
              className={
                i === 2
                  ? row.status
                  : i === 1 && attempt?.attempt === "timeout"
                    ? "mismatch"
                    : ""
              }
            >
              <Icon />
            </i>
            <strong>{label}</strong>
            <small>{value}</small>
            {i < 2 && <ArrowRight className="arrow" />}
          </div>
        ))}
      </section>
      <nav className="tabs">
        {["Evidence", "Timeline", "Investigation"].map((t) => (
          <button
            key={t}
            className={tab === t ? "chosen" : ""}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {tab === "Evidence" && (
        <section>
          <div className="between sub">
            <strong>Destination check</strong>
            <code>REV {d.revision}</code>
          </div>
          <table>
            <thead>
              <tr>
                <th>Field</th>
                <th>Expected</th>
                <th>Observed</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Jobs", "1", String(jobs.length)],
                ["Branch", row.branch, jobs.map((j) => j.branch).join(", ")],
                [
                  "Owner",
                  "Assigned",
                  jobs.map((j) => j.owner || "Unassigned").join(", "),
                ],
              ].map(([field, expected, value], i) => (
                <tr key={field}>
                  <td>{field}</td>
                  <td>{title(expected)}</td>
                  <td
                    className={
                      d.complete &&
                      d.fresh &&
                      (i === 0
                        ? jobs.length !== 1
                        : i === 1
                          ? jobs.some((j) => j.branch !== row.branch)
                          : jobs.some((j) => !j.owner))
                        ? "diff"
                        : ""
                    }
                  >
                    {!d.complete || !d.fresh ? "Unknown" : title(value) || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tiny">
            Source · {clock(row.submitted)} /{" "}
            {d.complete && d.fresh
              ? "Complete CRM read"
              : "Evidence unavailable or stale"}
            {row.owner ? "  /  Assigned to " + row.owner : ""}
          </p>
        </section>
      )}
      {tab === "Timeline" && (
        <section className="events">
          {[
            ...d.attempts.map((a) => ({
              created_at: a.received_at,
              actor: "Delivery",
              action: title(a.attempt),
            })),
            ...d.history,
          ]
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
            .map((x, i) => (
              <div key={i}>
                <History />
                <div>
                  <strong>{x.action}</strong>
                  <small>
                    {x.actor} · {clock(x.created_at)}
                  </small>
                </div>
              </div>
            ))}
        </section>
      )}
      {tab === "Investigation" && (
        <section className="investigation">
          {report && report.revision === d.revision ? (
            <>
              <small>
                {report.mode} · Revision {report.revision}
              </small>
              <h3>{report.next}</h3>
              <small>Based on {report.citations.join(", ")}</small>
              {Object.entries(report.facts).map(([key, val]) => (
                <p key={key}>
                  <code>{key}</code> {val}
                </p>
              ))}
            </>
          ) : (
            <p>
              Investigate this revision to compare the source, delivery attempts
              and CRM evidence.
            </p>
          )}
        </section>
      )}
      {demo && (
        <div className="simulation">
          <label htmlFor="scenario">Simulate a handoff</label>
          <select
            disabled={!!busy}
            id="scenario"
            value=""
            onChange={(e) => act("simulate", e.target.value)}
          >
            <option disabled value="">
              Choose a scenario…
            </option>
            <option value="lost-response">Response lost after save</option>
            <option value="disconnected">CRM offline</option>
            <option value="dropped-trigger">Dropped trigger</option>
            <option value="unassigned">Owner missing</option>
            <option value="duplicate-jobs">Duplicate jobs</option>
            <option value="reconnected">Restore healthy handoff</option>
          </select>
        </div>
      )}
      {d.plan && (
        <section className="plan">
          <strong>Review sandbox change · {d.plan.target}</strong>
          <p>Unassigned → {d.plan.owner}</p>
          <small>
            Demo reviewer · Expires {clock(d.plan.expires)} · No external writes
          </small>
          <input
            aria-label="Review reason"
            value={reason}
            maxLength={200}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why approve or cancel?"
          />
          <div className="inline">
            <button
              disabled={!reason.trim() || !!busy}
              onClick={() => act("cancel")}
            >
              Cancel
            </button>
            <button
              className="primary"
              disabled={!reason.trim() || !!busy}
              onClick={() => act("approve")}
            >
              <Check />
              Approve & verify
            </button>
          </div>
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      {canAct && (
        <footer>
          <button
            className="primary"
            disabled={!!busy}
            onClick={() => act("investigate")}
          >
            <FileSearch />
            {busy === "investigate" ? "Investigating…" : "Investigate"}
          </button>
          {d.canFix && !d.plan && (
            <button disabled={!!busy} onClick={() => act("preview")}>
              <ClipboardCheck />
              Preview change
            </button>
          )}
          {review(row) && !row.owner && (
            <button disabled={!!busy} onClick={() => act("assign")}>
              <UserPlus />
              Assign to me
            </button>
          )}
          {demo && !d.plan && (
            <button
              className="icon"
              disabled={!!busy}
              title="Recheck fixture"
              aria-label="Recheck fixture"
              onClick={() => act("recheck")}
            >
              <RefreshCw />
            </button>
          )}
        </footer>
      )}
    </article>
  );
}
