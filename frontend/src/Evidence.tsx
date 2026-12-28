import { useState } from "react";
import {
  Check,
  ChevronRight,
  CircleHelp,
  CircleAlert,
  Database,
  FileText,
  Workflow,
  AlertTriangle,
  Clock3,
  Boxes,
  FileSearch,
  Sparkles,
  History,
  MessageSquare,
  Activity,
} from "lucide-react";
import {
  clock,
  issues,
  stamp,
  title,
  type Detail,
  type Report,
  type Row,
} from "./api";

type Stage = "source" | "attempt" | "crm";
export function Route({
  row,
  d,
  stage,
  select,
}: {
  row: Row;
  d: Detail;
  stage?: Stage;
  select: (s: Stage) => void;
}) {
  const read = d.complete && d.fresh && !d.issue && row.status !== "unknown";
  const count = new Set(d.jobs.map((j) => j.job_id)).size;
  const attempt = d.attempts.at(-1)?.attempt;
  const automation =
    attempt === "success"
      ? "ok"
      : attempt === "submitted"
        ? "wait"
        : !attempt
          ? "idle"
          : "warn";
  const crm = !read
    ? "idle"
    : row.status === "pending"
      ? "wait"
      : row.status === "verified"
        ? "ok"
        : "warn";
  const stops = [
    {
      id: "source",
      icon: FileText,
      name: "Source",
      value: title(row.branch),
      state: "ok",
    },
    {
      id: "attempt",
      icon: Workflow,
      name: d.adapter === "Fielddesk" ? "AI checks" : "Automation",
      value: attempt ? title(attempt) : "No event",
      state: automation,
    },
    {
      id: "crm",
      icon: Database,
      name: d.adapter === "Fielddesk" ? "Fielddesk" : "Destination",
      value: read
        ? count +
          (d.adapter === "Fielddesk" ? " draft" : " job") +
          (count === 1 ? "" : "s")
        : "Unknown",
      state: crm,
    },
  ] as const;
  return (
    <section className="route" aria-label="Handoff path">
      <svg
        className="trace"
        preserveAspectRatio="none"
        viewBox="0 0 600 80"
        fill="none"
        aria-hidden="true"
      >
        {[automation, crm].map((state, i) => (
          <g
            key={i}
            className={state}
            transform={"translate(" + i * 200 + " 0)"}
          >
            <path d="M100 40H300" className="line" />
            <path d="M100 40H300" className="stream" />
            <path
              d="M100 40H150Q160 40 170 30L180 20Q185 15 195 15H210Q220 15 230 25L240 35Q245 40 255 40H300"
              className="echo"
            />
            <path
              d="M100 40H155Q165 40 175 50L185 60Q190 65 200 65H210Q220 65 230 55L240 45Q245 40 255 40H300"
              className="echo"
            />
            <path d="M196 34L203 40L196 46" className="arrow" />
          </g>
        ))}
      </svg>
      {stops.map((s) => {
        const Mark =
          s.state === "ok"
            ? Check
            : s.state === "warn"
              ? AlertTriangle
              : s.state === "wait"
                ? Clock3
                : CircleHelp;
        return (
          <button
            key={s.id}
            className={"stop " + s.state}
            aria-pressed={stage === s.id}
            onClick={() => select(s.id)}
          >
            <span className="station">
              <s.icon />
              <i>
                <Mark />
              </i>
            </span>
            <b>{s.name}</b>
            <small>{s.value}</small>
          </button>
        );
      })}
    </section>
  );
}

export function Evidence({
  row,
  d,
  stage,
}: {
  row: Row;
  d: Detail;
  stage?: Stage;
}) {
  const jobs = [...new Map(d.jobs.map((j) => [j.job_id, j])).values()];
  const read = d.fresh && d.complete && !d.issue && row.status !== "unknown";
  if (stage === "source")
    return (
      <section className="evidence-block">
        <h3>
          <FileText />
          Source record
        </h3>
        <dl>
          <dt>Enquiry ID</dt>
          <dd>{row.key}</dd>
          <dt>Requested branch</dt>
          <dd>{row.branch}</dd>
          <dt>Submitted</dt>
          <dd>{new Date(row.submitted).toLocaleString()}</dd>
          <dt>Recorded by Relay</dt>
          <dd>{new Date(d.received).toLocaleString()}</dd>
        </dl>
        <p className="hint">
          {d.adapter === "Fielddesk"
            ? "The expected return is a reviewed draft for this exact request. Its contents must match a checked run."
            : "A single job with this enquiry ID, requested branch and an owner is due within five minutes."}
        </p>
      </section>
    );
  if (stage === "attempt")
    return (
      <section className="evidence-block">
        <h3>
          <Workflow />
          {d.adapter === "Fielddesk" ? "Model checks" : "Automation attempts"}
        </h3>
        {!d.attempts.length ? (
          <p className="hint">
            {d.adapter === "Fielddesk"
              ? "Process the request in Fielddesk to record an attempt."
              : "No workflow events were included. An export alone cannot tell us whether automation ran."}
          </p>
        ) : (
          d.attempts.map((a) => (
            <div key={a.event_id} className="attempt">
              <strong>{title(a.attempt)}</strong>
              <code>{a.event_id}</code>
              <time>{stamp(a.received_at)}</time>
            </div>
          ))
        )}
        <p className="hint">
          {d.adapter === "Fielddesk"
            ? "Success means the AI checks passed. Only the saved receipt confirms a return."
            : "An attempt records transport status. Use the destination check to confirm delivery."}
        </p>
      </section>
    );
  const fields = [
    {
      label: d.adapter === "Fielddesk" ? "Drafts" : "Jobs",
      expected: "1",
      actual: String(jobs.length),
      pass: jobs.length === 1,
    },
    {
      label: d.adapter === "Fielddesk" ? "Project" : "Branch",
      expected: row.branch,
      actual: jobs.map((j) => j.branch).join(", "),
      pass: jobs.length > 0 && jobs.every((j) => j.branch === row.branch),
    },
    {
      label: "Owner",
      expected: "Assigned",
      actual: jobs.map((j) => j.owner || "Unassigned").join(", "),
      pass: jobs.length > 0 && jobs.every((j) => j.owner?.trim()),
    },
  ];
  return (
    <section>
      <div className="between sub">
        <h3>Destination check</h3>
        <code>
          {d.adapter || "CRM"} · rev {d.revision}
        </code>
      </div>
      {!read && (
        <div className="warning">
          <CircleHelp />
          {issues[d.issue] || row.reason}{" "}
          {d.previousRead &&
            !d.fresh &&
            "Last complete read " + stamp(d.previousRead) + "."}
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th>Field</th>
            <th>Expected</th>
            <th>Observed</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((f) => (
            <tr key={f.label}>
              <td>{f.label}</td>
              <td>{f.expected}</td>
              <td className={read && !f.pass ? "diff" : ""}>
                <span className="cell">
                  {!read ? (
                    <CircleHelp />
                  ) : f.pass ? (
                    <Check className="ok" />
                  ) : (
                    <CircleAlert />
                  )}
                  {read ? f.actual || "—" : "Unknown"}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="read-note">
        <History />
        {d.captured ? "Read " + clock(d.captured) : "Awaiting check"} ·{" "}
        {read ? "Complete" : "Limited evidence"}
        {typeof d.durationMs === "number" && " · " + d.durationMs + " ms"}
      </div>
      {jobs.length > 0 && (
        <details open={stage === "crm"}>
          <summary>
            <Boxes />
            Destination records ({jobs.length})
          </summary>
          {jobs.map((j) => (
            <div key={j.job_id} className="attempt">
              <code>{j.job_id}</code>
              <span>{j.branch}</span>
              <strong>{j.owner || "Unassigned"}</strong>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

export function Investigation({
  d,
  report,
  onCite,
}: {
  d: Detail;
  report?: Report | null;
  onCite: (s: Stage) => void;
}) {
  if (!report || report.revision !== d.revision)
    return (
      <div className="empty">
        <FileSearch />
        <h3>No investigation on this revision</h3>
        <p>
          Choose Investigate to review the source, attempts and destination
          together.
        </p>
      </div>
    );
  return (
    <section className="investigation">
      <div className="between sub">
        <h3>
          {report.mode === "Model + rules" && report.provider
            ? report.provider + " + rules"
            : report.mode}
        </h3>
        <code>
          rev {report.revision}
          {report.durationMs != null && " · " + report.durationMs + " ms"}
        </code>
      </div>
      {report.fallback && <p className="warning">{report.fallback}</p>}
      {Object.entries(report.facts).map(([key, value]) => (
        <button
          className="citation"
          key={key}
          onClick={() => onCite(key as Stage)}
        >
          <code>{report.references?.[key] || title(key)}</code>
          <span>{value}</span>
          <ChevronRight />
        </button>
      ))}
      {report.question && (
        <div className="draft">
          <h3>
            <Sparkles />
            {report.model || "AI"} · question for review{" "}
            {report.tokens ? " · " + report.tokens + " tokens" : ""}
          </h3>
          <p>{report.question}</p>
        </div>
      )}
      <div className="next-step">
        <small>Next check</small>
        <strong>{report.next}</strong>
        <p>Based on {report.citations.join(", ")}</p>
      </div>
    </section>
  );
}

export function Timeline({
  d,
  row,
  note,
  busy,
}: {
  d: Detail;
  row: Row;
  note?: (v: string) => Promise<boolean>;
  busy: boolean;
}) {
  const [text, setText] = useState("");
  const events = [
    {
      actor: "Source",
      action: "Submitted " + row.key,
      created_at: row.submitted,
      icon: FileText,
    },
    ...d.attempts.map((a) => ({
      actor: "Delivery · " + a.event_id,
      action: title(a.attempt),
      created_at: a.received_at,
      icon: Workflow,
    })),
    ...d.observations.map((o) => ({
      actor: "Destination · rev " + o.revision,
      action: title(o.status) + " · " + o.reason,
      created_at: o.captured_at,
      icon: Database,
    })),
    ...d.history
      .filter((item) => item.actor !== "Relay")
      .map((i) => ({
        ...i,
        icon: i.action.startsWith("Note") ? MessageSquare : Activity,
      })),
  ].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return (
    <section className="events">
      {note && (
        <form
          className="inline"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await note(text)) setText("");
          }}
        >
          <input
            value={text}
            aria-label="Operator note"
            maxLength={200}
            placeholder="Add a note for your team"
            onChange={(e) => setText(e.target.value)}
          />
          <button disabled={busy || !text.trim()}>Add note</button>
        </form>
      )}
      {events.map((e, i) => (
        <div key={i} className="event">
          <span>
            <e.icon />
          </span>
          <div>
            <strong>{e.action}</strong>
            <small>{e.actor}</small>
          </div>
          <time
            dateTime={e.created_at}
            title={new Date(e.created_at).toLocaleString()}
          >
            {stamp(e.created_at)}
          </time>
        </div>
      ))}
    </section>
  );
}
