import {
  ArrowUpRight,
  RefreshCw,
  ShieldCheck,
  Inbox,
  Activity,
  ArrowDownToLine,
  ReceiptText,
} from "lucide-react";
import Evidence from "./Evidence";
import {
  apps,
  relay,
  states,
  help,
  stamp,
  type State,
  type Snapshot,
} from "./contract";
export type Action = (op: string, payload?: Record<string, unknown>) => void;
export function Receipt({ app, item }: { app: State; item: Snapshot }) {
  const r = item.result;
  if (!r) return null;
  return (
    <div className="ex-links">
      <a
        target="_blank"
        rel="noreferrer"
        href={relay(app.port, "experiments", "return-" + r.delivery.id)}
      >
        Compare a prompt fix
        <ArrowUpRight />
      </a>
      <a
        target="_blank"
        rel="noreferrer"
        href={relay(app.port, "traces", r.run_id)}
      >
        <Activity />
        Trace #{r.run_id}
      </a>
      {item.trace && (
        <a
          target="_blank"
          rel="noreferrer"
          href={relay(app.port, "traces", "live-" + item.trace.id)}
        >
          App trace #{item.trace.id}
        </a>
      )}
      <a
        target="_blank"
        rel="noreferrer"
        href={relay(app.port, "traces", "session-request-" + r.invocation)}
      >
        Follow session <ArrowUpRight />
      </a>
      <a
        target="_blank"
        rel="noreferrer"
        href={relay(app.port, "developer", "invocation-" + r.invocation)}
      >
        Request #{r.invocation}
      </a>
    </div>
  );
}
export function Timeline({ app, item }: { app: State; item: Snapshot }) {
  const r = item.result;
  return (
    <>
      <ol className="ex-events">
        {item.events.map(({ at, event }, n) => (
          <li key={n}>
            <time dateTime={at}>{stamp(at)}</time>
            {event}
          </li>
        ))}
      </ol>
      {r && (
        <>
          <Receipt app={app} item={item} />
          <details>
            <summary>Request and tool calls</summary>
            <code>{r.request_id}</code>
            <p>
              {r.agent.name} v{r.agent.version} ·{" "}
              {app.recorded ? "Scripted response" : r.model}
            </p>
            {r.trace.map((step, i) => (
              <div key={i} className="ex-row">
                <span>
                  {step.label} {step.status}
                </span>
                <small>
                  {step.input != null
                    ? step.input + " in · " + step.output + " out · "
                    : ""}
                  {step.ms} ms
                </small>
              </div>
            ))}
          </details>
        </>
      )}
    </>
  );
}
export function Outcome({
  app,
  item,
  busy,
  act,
}: {
  app: State;
  item: Snapshot;
  busy: string;
  act: Action;
}) {
  const r = item.result,
    info = apps[app.kind],
    s = r?.delivery.state;
  const disabled = !!busy || !app.connected;
  const button = (op: string, label: string) =>
    busy === op ? "Working…" : label;
  if (!r || !s)
    return (
      <section className="ex-card ex-ready">
        <Inbox />
        <h3>{info.draft}</h3>
        <p>
          {app.connected
            ? app.recorded
              ? "Inspect the source, then run this revision with scripted responses."
              : "Inspect the source before sending this revision to Relay and hosted Gemini."
            : "No invocation key configured. You can still inspect saved records."}
        </p>
        <button
          className="ex-primary"
          disabled={disabled}
          onClick={() => act("generate")}
        >
          {button("generate", info.action)}
        </button>
        <details>
          <summary>Already tried this revision?</summary>
          <p>
            Read the existing invocation receipt without generating another
            result.
          </p>
          <button disabled={disabled} onClick={() => act("recover")}>
            <ReceiptText />
            {button("recover", "Find saved result")}
          </button>
        </details>
      </section>
    );
  const canCollect =
    ["review", "approved", "unknown", "expired"].includes(s) && !item.receipt;
  return (
    <section className="ex-card">
      <div className="ex-row">
        <h3>{info.draft}</h3>
        <em data-state={s}>{states[s]}</em>
      </div>
      <Evidence
        kind={app.kind}
        output={r.output}
        checks={r.checks}
        judge={r.judge}
      />
      <div className="ex-effects">
        {item.receipt && (
          <details>
            <summary>
              <ShieldCheck /> Saved in local {info.store}
            </summary>
            <pre>{JSON.stringify(item.receipt.output, null, 2)}</pre>
            <code>
              Decision {item.receipt.decision.slice(0, 12)} · trace #
              {item.receipt.run_id}
            </code>
          </details>
        )}
        <p>
          {item.receipt && s !== "verified"
            ? "Saved locally. Recheck the destination before relying on it."
            : help[s]}
        </p>
        <div className="ex-buttons">
          <a
            className={
              s === "review" || s === "expired" ? "ex-primary" : "ex-secondary"
            }
            rel="noreferrer"
            target="_blank"
            href={relay(app.port, "approvals", "return-" + r.delivery.id)}
          >
            {s === "review" || s === "expired"
              ? "Review in Relay"
              : "View in Relay"}
            <ArrowUpRight />
          </a>
          {canCollect && (
            <button
              className={s === "approved" ? "ex-primary" : ""}
              disabled={disabled}
              onClick={() => act("collect")}
            >
              <ArrowDownToLine />
              {button("collect", "Collect approved draft")}
            </button>
          )}
          {!canCollect && (
            <button disabled={disabled} onClick={() => act("verify")}>
              <RefreshCw />
              {button("verify", "Recheck destination")}
            </button>
          )}
        </div>
        <button
          className="ex-subtle"
          onClick={() => act("recover")}
          disabled={disabled}
        >
          <RefreshCw />
          {button("recover", "Refresh from Relay")}
        </button>
      </div>
    </section>
  );
}
