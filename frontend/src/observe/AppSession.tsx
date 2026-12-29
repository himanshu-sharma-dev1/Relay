import { useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Download,
  Route,
  Network,
  FileCheck2,
} from "lucide-react";
import { clock, stamp } from "../api";
import { states } from "../examples/contract";
import { useData, type PageProps, RequestState } from "../operations/shared";
import RecordSplit from "../workbench/RecordSplit";
import { saveFile } from "../workbench/shared";
import { duration } from "./metrics";
import {
  records,
  requestLabel,
  safeSession,
  sessionMetrics,
  traceLabel,
  type RequestItem,
  type TraceItem,
  type SessionData,
} from "./session";
import "./session.css";

export default function AppSession({
  desk,
  start,
}: { start: string } & PageProps) {
  const [kind, id] = start.split("-");
  const { data, error } = useData<SessionData>(
    "app-session?" + kind + "=" + id,
    desk,
  );
  const [selected, pick] = useState(start);
  const close = () =>
    desk.jump("traces", data ? "app-" + data.application.id : "live");
  if (!data || error)
    return (
      <section className="wb-card wb-stack">
        <RequestState
          title="application session"
          error={error}
          retry={() => desk.load()}
        />
        {error && <button onClick={close}>Open live apps</button>}
      </section>
    );
  const rows = records(data);
  const current = rows.find(
    (r) =>
      r.key === selected || r.traces.some((t) => "trace-" + t.id === selected),
  );
  const summary = sessionMetrics(data);
  const example = !!desk.box?.examples;
  return (
    <section className="wb-stack ob-session" aria-label="Application session">
      <div className="wb-stack wb-card">
        <div className="wb-row">
          <div>
            <h3>
              <Route /> {data.application.name} · {data.application.environment}
            </h3>
            <p>
              Session <code>{data.session_id}</code> · {stamp(rows[0]?.created)}{" "}
              to {stamp(rows.at(-1)?.created)}
            </p>
          </div>
          <div className="wb-row start">
            <button onClick={close}>
              <ArrowLeft /> App traces
            </button>
            <button
              onClick={() =>
                saveFile("relay-session", safeSession(data, example))
              }
            >
              <Download /> Export metrics
            </button>
          </div>
        </div>
        <div className="ob-session-stats">
          <div>
            <b>{data.requests.length} requests</b>
            <small>
              {summary.held} held by checks · {summary.verified} verified
            </small>
          </div>
          <div>
            <b>{data.traces.length} app traces</b>
            <small>
              {summary.tools} tool spans · {summary.retries} retry spans
            </small>
          </div>
          <div>
            <b>{summary.calls} Relay model stages</b>
            <small>{summary.replays} client replays · counted once</small>
          </div>
          <div>
            <b>{summary.usd == null ? "—" : "$" + summary.usd.toFixed(7)}</b>
            <small>
              {example ? "Illustrative" : "Estimated"} · {summary.metered} of{" "}
              {data.requests.length} priced
            </small>
          </div>
        </div>
        {summary.partial && (
          <p role="status">
            Limited to 100 of {data.total.requests} requests and up to 100 of{" "}
            {data.total.traces} traces. Totals above apply to visible records
            only.
          </p>
        )}
        <small>
          Only explicit links attach app traces to requests. Cost counts Relay
          runs once and excludes external model spans. Refresh to read the
          latest saved check.
        </small>
      </div>
      <RecordSplit label="session records" active={selected}>
        <aside className="wb-card wb-list" aria-label="Session history">
          <h3>Session history</h3>
          {rows.map((row) => (
            <button
              key={row.key}
              aria-pressed={current === row}
              onClick={() => {
                pick(row.key);
                desk.remember("session-" + row.key);
              }}
            >
              {row.job ? <FileCheck2 /> : <Network />}
              <span>
                <b>
                  {row.job
                    ? "Request #" + row.job.id
                    : "Trace #" + row.traces[0].id}
                </b>
                <small>
                  {row.job?.destination &&
                    "Source v" + row.job.destination.version + " · "}
                  {clock(row.created)}
                </small>
                <small data-state={row.job?.destination?.state}>
                  {row.label}
                </small>
              </span>
            </button>
          ))}
        </aside>
        {current ? (
          <div className="wb-stack">
            {current.job && <RequestProof job={current.job} desk={desk} />}
            <section className="wb-card wb-stack">
              <h3>
                <Network /> App traces · {current.traces.length}
              </h3>
              {!current.job && (
                <p>
                  {current.traces[0].invocation
                    ? "The linked request falls outside this window."
                    : "This app reported a trace without an invocation link."}
                </p>
              )}
              {!current.traces.length && (
                <p>
                  No linked app trace in this window. The stored request and
                  receipt history are still available.
                </p>
              )}
              {current.traces.map((t) => (
                <TraceRow key={t.id} trace={t} desk={desk} />
              ))}
            </section>
          </div>
        ) : (
          <p role="status">
            This record is outside the current window. Select an attempt in
            session history.
          </p>
        )}
      </RecordSplit>
    </section>
  );
}
function RequestProof({ job: r, desk }: PageProps & { job: RequestItem }) {
  const target = r.destination;
  const review =
    target?.state === "rejected" ? "Draft declined" : "Review recorded";
  return (
    <section className="wb-card wb-stack">
      <div className="wb-row">
        <h3>
          {r.agent} · v{r.version}
        </h3>
        <b data-state={target?.state}>{requestLabel(r)}</b>
      </div>
      <ol className="ob-session-path">
        <li>
          <span>{clock(r.created)}</span>
          <div>
            <b>Request #{r.id}</b>
            <small>
              {target
                ? "Source revision " + target.version
                : "No destination configured"}{" "}
              · {r.replays} replays
            </small>
          </div>
        </li>
        <li>
          <span>{r.ms == null ? "—" : duration(r.ms)}</span>
          <div>
            <b>
              {r.run
                ? r.passed
                  ? "Checks passed"
                  : "Held by checks"
                : "Waiting for agent"}
            </b>
            <small>
              {r.checks_failed} failed checks ·{" "}
              {r.score != null ? "Judge " + r.score + "/5" : "No judge score"} ·{" "}
              {r.usage.tokens == null
                ? "Usage unknown"
                : r.usage.tokens + " tokens"}
            </small>
          </div>
        </li>
        {r.read_at && (
          <li>
            <span>{clock(r.read_at)}</span>
            <div>
              <b>Client read the result</b>
              <small>{r.reads} reads · latest shown</small>
            </div>
          </li>
        )}
        {target?.decided && (
          <li>
            <span>{clock(target.decided)}</span>
            <div>
              <b>{review}</b>
              <small>Decision for source v{target.version}</small>
            </div>
          </li>
        )}
        {target && (
          <li data-state={target.state}>
            <span>{r.observation ? clock(r.observation.created) : "—"}</span>
            <div>
              <b>
                {r.observation
                  ? "Last destination check"
                  : "Awaiting independent check"}
              </b>
              <small>
                {r.observation
                  ? states[r.observation.state]
                  : "No receipt read from the destination."}
              </small>
            </div>
          </li>
        )}
      </ol>
      <div className="wb-row start">
        <button onClick={() => desk.jump("developer", "invocation-" + r.id)}>
          Request #{r.id} <ArrowUpRight />
        </button>
        {r.run && (
          <button onClick={() => desk.jump("traces", r.run!)}>
            Trace #{r.run} <ArrowUpRight />
          </button>
        )}
        {target && (
          <button onClick={() => desk.jump("approvals", "return-" + target.id)}>
            Return #{target.id} <ArrowUpRight />
          </button>
        )}
        {target && r.passed === false && (
          <button
            onClick={() => desk.jump("experiments", "return-" + target.id)}
          >
            Compare a prompt fix
          </button>
        )}
      </div>
    </section>
  );
}
function TraceRow({ desk, trace: t }: PageProps & { trace: TraceItem }) {
  return (
    <div className="wb-row ob-session-trace">
      <div>
        <b>{t.name}</b>
        <small>
          {traceLabel(t)} · {duration(t.ms)} · {t.spans} spans · {t.models}{" "}
          model spans
        </small>
      </div>
      <button onClick={() => desk.jump("traces", "live-" + t.id)}>
        View spans #{t.id} <ArrowUpRight />
      </button>
    </div>
  );
}
