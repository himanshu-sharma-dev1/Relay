import {
  ArrowUpRight,
  Check,
  CircleDashed,
  Pause,
  Route,
  TriangleAlert,
} from "lucide-react";
import { stamp } from "../api";
import { duration } from "../observe/metrics";
import { apps, appUrl, help } from "../examples/contract";
import type { PageProps } from "../operations/shared";
import type { Invocation, Application } from "./data";
import { disagreement, groupOf, groups, label } from "./outcomes";

function Milestone({
  state,
  title,
  detail,
}: {
  state: "ok" | "waiting" | "issue" | "unknown";
  title: string;
  detail: string;
}) {
  const Icon = {
    ok: Check,
    waiting: Pause,
    issue: TriangleAlert,
    unknown: CircleDashed,
  }[state];
  return (
    <li data-state={state}>
      <span>
        <Icon aria-hidden="true" />
      </span>
      <div>
        <b>{title}</b>
        <small>{detail}</small>
      </div>
    </li>
  );
}

export default function RequestDetail({
  desk,
  row,
  app,
}: PageProps & { row: Invocation; app?: Application }) {
  const dest = row.destination;
  const group = groupOf(row);
  const present = row.run != null;
  const flags = row.failed_checks;
  const paused =
    group === "held" || group === "investigate" || group === "rejected";
  const returns = dest ? help[dest.state] : undefined;
  const issue = disagreement(row);
  return (
    <section className="wb-card wb-stack req-detail">
      <header className="wb-row">
        <h3>
          <Route />
          {dest ? dest.source + " · v" + dest.version : "Request #" + row.id}
        </h3>
        <b
          className="req-state"
          style={{ color: "var(--" + groups[group].tone + ")" }}
        >
          {label(row)}
        </b>
      </header>
      <div>
        <b>{app ? app.name + " · " + app.environment : row.client}</b>
        <code>{row.request_id}</code>
        <small>
          {stamp(row.created)} · {row.agent} v{row.version}
        </small>
      </div>
      <ol className="req-path" aria-label="Request progress">
        <Milestone
          state="ok"
          title="Request received"
          detail={
            row.traces.length
              ? row.traces.length +
                " linked app " +
                (row.traces.length === 1 ? "trace" : "traces")
              : "No app trace linked"
          }
        />
        <Milestone
          state={!present ? "waiting" : row.passed ? "ok" : "issue"}
          title={
            !present
              ? "Waiting for result"
              : row.passed
                ? "Checks passed"
                : "Checks failed"
          }
          detail={
            row.score != null
              ? "Judge " + row.score + "/5 · advisory"
              : !present
                ? "Check the same ID before retrying."
                : "No judge score"
          }
        />
        <Milestone
          state={
            group === "verified"
              ? "ok"
              : paused
                ? "issue"
                : dest
                  ? "waiting"
                  : "unknown"
          }
          title={
            group === "verified"
              ? "Verified in app"
              : !dest
                ? "Destination untracked"
                : label(row)
          }
          detail={
            dest
              ? dest.expires && group === "approved"
                ? "Collect by " + stamp(dest.expires)
                : "Last change " + stamp(dest.updated)
              : "No destination reader on this request"
          }
        />
      </ol>
      {!!flags.length && (
        <div className="req-reason">
          <b>{issue ? "A high judge score missed a rule" : "Failed checks"}</b>
          <ul>
            {flags.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
      )}
      <p>
        {returns ??
          (present
            ? "A receipt read shows that Relay served the result. Verification requires an independent read from the destination."
            : "No completed run is attached yet. Use the original request ID to check its status.")}
      </p>
      <div className="req-actions">
        {row.delivery && (
          <button
            className="req-open"
            onClick={() => desk.jump("approvals", "return-" + row.delivery)}
          >
            App return #{row.delivery}
            <ArrowUpRight />
          </button>
        )}
        {row.session_id && row.application && (
          <button
            onClick={() => desk.jump("traces", "session-request-" + row.id)}
          >
            Follow session <ArrowUpRight />
          </button>
        )}
        {row.delivery && row.passed === false && (
          <button
            onClick={() => desk.jump("experiments", "return-" + row.delivery)}
          >
            Compare a prompt fix
          </button>
        )}
        {dest && desk.box?.examples && (
          <a
            href={appUrl(dest.kind, dest.source)}
            target="_blank"
            rel="noreferrer"
          >
            Open {apps[dest.kind].short}
            <ArrowUpRight />
          </a>
        )}
        {row.run && (
          <button onClick={() => desk.jump("traces", row.run!)}>
            Trace #{row.run}
            <ArrowUpRight />
          </button>
        )}
        {row.traces.map((id) => (
          <button key={id} onClick={() => desk.jump("traces", "live-" + id)}>
            App trace #{id}
          </button>
        ))}
      </div>
      <dl className="req-meta">
        <div>
          <dt>Model</dt>
          <dd>{row.model ?? "Pending"}</dd>
        </div>
        <div>
          <dt>Relay duration</dt>
          <dd>{row.ms == null ? "—" : duration(row.ms)}</dd>
        </div>
        <div>
          <dt>{desk.box?.examples ? "Example usage" : "Usage"}</dt>
          <dd>
            {row.usage.tokens == null
              ? "Unknown tokens"
              : row.usage.tokens.toLocaleString() + " tokens"}{" "}
            ·{" "}
            {row.usage.usd == null
              ? "Unpriced"
              : "$" + row.usage.usd.toFixed(7)}
          </dd>
        </div>
        <div>
          <dt>Client reads</dt>
          <dd>
            {row.reads
              ? row.reads + " receipt " + (row.reads === 1 ? "read" : "reads")
              : "No recorded read"}
          </dd>
        </div>
        <div>
          <dt>Last read</dt>
          <dd>{row.read_at ? stamp(row.read_at) : "—"}</dd>
        </div>
        <div>
          <dt>Saved responses</dt>
          <dd>
            {row.replays} {row.replays === 1 ? "replay" : "replays"}
          </dd>
        </div>
        {row.session_id && (
          <div>
            <dt>Session</dt>
            <dd>{row.session_id}</dd>
          </div>
        )}
        {row.correlation_id && (
          <div>
            <dt>Correlation</dt>
            <dd>{row.correlation_id}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
