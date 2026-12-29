import { useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  RefreshCw,
  Check,
  X,
  Cable,
  ShieldCheck,
} from "lucide-react";
import { useData, type PageProps } from "./shared";
import { Frame } from "../workbench/shared";
import RecordSplit from "../workbench/RecordSplit";
import Evidence from "../examples/Evidence";
import {
  apps,
  appUrl,
  help,
  states,
  stamp,
  type Judge,
  type Output,
  type Delivery,
} from "../examples/contract";
import "./returns.css";

export type Receipt = Delivery & {
  source: string | object | null;
  result: Output;
  agent: { name: string; version: number };
  checks: Record<string, boolean>;
  judge: Judge;
  reads: {
    id: number;
    state: Delivery["state"];
    evidence: { reason: string; fields?: string[] };
    created: string;
  }[];
  references: { ref: string; text: string }[];
  reason: string;
  decided: string | null;
  enabled: boolean;
  signature?: string;
};

export default function ClientReturns({
  desk,
  items,
  id,
}: { items: Delivery[]; id: number } & PageProps) {
  return (
    <Frame
      category="Operate / Approvals"
      title="App returns"
      description="Compare a draft with its original source. Only the originating app can collect an approval."
      tools={
        <>
          <button onClick={() => desk.go("approvals")}>
            <ArrowLeft /> All decisions
          </button>
          <button onClick={() => desk.jump("activity", "returns")}>
            Return activity
          </button>
          <button onClick={() => desk.load()}>
            <RefreshCw /> Refresh returns
          </button>
        </>
      }
      loading={false}
      retry={() => desk.load()}
    >
      <RecordSplit label="app returns" active={items.length ? id : undefined}>
        <aside className="wb-list wb-card">
          <h3>
            <Cable />
            Requests <small>{items.length}</small>
          </h3>
          {items.map((x) => (
            <button
              key={x.id}
              aria-pressed={x.id === id}
              onClick={() => desk.jump("approvals", "return-" + x.id)}
            >
              <span>
                <b>
                  {x.source_id} · v{x.source_version}
                </b>
                <small>
                  {apps[x.kind].short} · {states[x.state]}
                </small>
              </span>
            </button>
          ))}
          {!items.length && <p>Use a connected app to create a draft first.</p>}
        </aside>
        <Review key={id} id={id} desk={desk} />
      </RecordSplit>
    </Frame>
  );
}
function Review({ desk, id }: PageProps & { id: number }) {
  const q = useData<Receipt>("returns?id=" + id, desk);
  const [note, write] = useState(""),
    [preview, show] = useState<Receipt>();
  async function action(op: string) {
    const r = await q.post<Receipt>(
      { op, id, signature: preview?.signature, reason: note },
      op !== "preview",
    );
    show(op === "preview" ? r : undefined);
    if (!r || op === "preview") await desk.load();
  }
  const row = q.data;
  if (!row)
    return (
      <div className="wb-card">
        {q.error ? (
          <>
            <p role="alert">{q.error}</p>
            <button onClick={() => desk.load()}>Retry request</button>
          </>
        ) : (
          <p role="status">Opening return…</p>
        )}
      </div>
    );
  const state = row.state;
  const allowed = row.enabled && ["review", "expired"].includes(state);
  const reviewing =
    allowed && preview?.signature && preview.updated === row.updated;
  return (
    <article className="wb-card wb-stack return-detail" aria-busy={q.busy}>
      <div className="wb-row">
        <h3>
          {row.source_id} · v{row.source_version}
        </h3>
        <span className="return-state" data-state={state}>
          {states[state]}
        </span>
        <a
          href={appUrl(row.kind, row.source_id)}
          target="_blank"
          rel="noreferrer"
        >
          Open {apps[row.kind].short} <ArrowUpRight />
        </a>
      </div>
      <small>
        {row.name} · {row.agent.name} v{row.agent.version} ·{" "}
        {stamp(row.updated)}
      </small>
      <div className="return-pair">
        <section>
          <h4>{apps[row.kind].source}</h4>
          <pre>
            {typeof row.source === "string"
              ? row.source
              : JSON.stringify(row.source, null, 2)}
          </pre>
          {row.references?.map((r) => (
            <details key={r.ref}>
              <summary>{r.ref}</summary>
              <p>{r.text}</p>
            </details>
          ))}
        </section>
        <section>
          <h4>{apps[row.kind].draft}</h4>
          <Evidence
            kind={row.kind}
            output={row.result}
            checks={row.checks}
            judge={row.judge}
          />
        </section>
      </div>
      <div className="return-decision">
        <h3>
          <ShieldCheck />
          {reviewing ? "Source and revision match" : states[state]}
        </h3>
        {row.enabled ? (
          <p>
            {reviewing
              ? "The app has no stored result. Approval allows it to collect this exact draft for 30 minutes. No messages, GitHub changes or payments."
              : state === "review"
                ? "Check the current source and local receipt before deciding."
                : help[state]}
          </p>
        ) : (
          <p>Client access is inactive. This request cannot be collected.</p>
        )}
        {row.decided && (
          <p>
            {row.reviewer} · {stamp(row.decided)}{" "}
            {row.reason && " · " + row.reason}
          </p>
        )}
        {state === "approved" && row.expires && (
          <p>Valid until {stamp(row.expires)}</p>
        )}
        {q.error && <p role="alert">{q.error}</p>}
        {reviewing ? (
          <>
            <label>
              Review note · optional
              <input
                maxLength={280}
                value={note}
                onChange={(e) => write(e.target.value)}
                placeholder="What did you check?"
              />
            </label>
            <div className="wb-row">
              <button
                className="primary"
                disabled={q.busy}
                onClick={() => action("approve")}
              >
                <Check />
                Approve return
              </button>
              <button disabled={q.busy} onClick={() => action("reject")}>
                <X />
                Reject draft
              </button>
              <button disabled={q.busy} onClick={() => show(undefined)}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <div className="wb-row">
            {allowed && (
              <button
                disabled={q.busy}
                className="primary"
                onClick={() => action("preview")}
              >
                Inspect current source
              </button>
            )}
            {state === "approved" && (
              <a
                target="_blank"
                rel="noreferrer"
                href={appUrl(row.kind, row.source_id)}
              >
                Collect in {apps[row.kind].short}
                <ArrowUpRight />
              </a>
            )}
            <button disabled={q.busy} onClick={() => action("verify")}>
              <RefreshCw /> Recheck destination
            </button>
          </div>
        )}
      </div>
      <div className="wb-row">
        <button onClick={() => desk.jump("experiments", "return-" + row.id)}>
          Compare a prompt fix
          <ArrowUpRight />
        </button>
        <button onClick={() => desk.jump("datasets", "trace-" + row.run)}>
          Create test case
          <ArrowUpRight />
        </button>
        <button onClick={() => desk.jump("traces", row.run)}>
          Trace #{row.run}
          <ArrowUpRight />
        </button>
        <button
          onClick={() => desk.jump("developer", "invocation-" + row.request)}
        >
          Request #{row.request}
          <ArrowUpRight />
        </button>
      </div>
      {!!row.reads.length && (
        <details className="return-reads" open>
          <summary>Independent reads · latest {row.reads.length}</summary>
          {row.reads.map((read) => (
            <div key={read.id}>
              <small>{stamp(read.created)}</small>
              <b>{states[read.state]}</b>{" "}
              <span>
                {read.evidence.reason} {read.evidence.fields?.join(", ")}
              </span>
            </div>
          ))}
        </details>
      )}
    </article>
  );
}
