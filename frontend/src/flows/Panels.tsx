import { useState, type CSSProperties } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  Copy,
  GitBranch,
  LoaderCircle,
  Plus,
  Route,
  ScanEye,
  ShieldCheck,
  Trash2,
  X,
  Workflow,
} from "lucide-react";
import { title, stamp } from "../api";
import { Tag } from "../Identity";
import {
  catalog,
  fields,
  keys,
  ports,
  type Field,
  type Port,
  type Selection,
} from "./model";
import type { Editor } from "./useEditor";
import { BatchActions, Coverage } from "./Coverage";

function PickValue({ ed }: { ed: Editor }) {
  const { node: n, mutate, data } = ed;
  if (!n || n.value === undefined) return null;
  const choose = (value: string) => mutate(n.id, { value });
  const menu =
    n.kind === "assign"
      ? ["@me", ...(data?.operators || [])]
      : n.kind === "snooze"
        ? ["15", "60", "240", "1440"]
        : n.kind === "priority"
          ? fields.priority[1]
          : n.field
            ? fields[n.field][1]
            : [];
  const name = n.field ? "Match value" : catalog[n.kind][0];
  return (
    <label>
      {name}
      {menu.length ? (
        <select value={n.value} onChange={(e) => choose(e.target.value)}>
          {menu.map((v) => (
            <option key={v} value={v}>
              {v === "@me"
                ? "Run owner"
                : n.kind === "snooze"
                  ? v + " minutes"
                  : n.kind === "assign"
                    ? v
                    : title(v)}
            </option>
          ))}
        </select>
      ) : (
        <input
          value={n.value}
          maxLength={n.kind === "tag" ? 32 : n.kind === "note" ? 180 : 80}
          onChange={(e) => choose(e.target.value)}
          placeholder={n.field ? "Exact branch" : "Enter text"}
        />
      )}
    </label>
  );
}
export function Edit({ ed }: { ed: Editor }) {
  const { node: n, graph, external } = ed;
  if (!n)
    return (
      <div className="empty-flow">
        <ScanEye />
        <b>Choose a node</b>
        <p>
          Select a block to change its settings or connect an output. You can
          also drag a wire between ports.
        </p>
        <div className="jump-list">
          {graph.nodes.map((s) => (
            <button key={s.id} onClick={() => ed.choose(s.id)}>
              <code>{s.id}</code>
              {catalog[s.kind][0]}
              <ArrowRight />
            </button>
          ))}
        </div>
      </div>
    );
  const [name, Icon, color, description] = catalog[n.kind];
  if (external)
    return (
      <div className="empty-flow">
        <GitBranch />
        <b>{external.labels[n.id]}</b>
        <p>
          {equivalent(external.labels[n.id])
            ? "Rebuild manually with " +
              equivalent(external.labels[n.id]) +
              " in AI workflows."
            : "Keep this operation in the external service."}
        </p>
        <p>
          External component ·{" "}
          {graph.edges.filter((e) => e.target === n.id).length} inputs ·{" "}
          {graph.edges.filter((e) => e.source === n.id).length} outputs. Only
          the component type and graph structure were read.
        </p>
        <button onClick={ed.returnToFlow}>Return to Relay flow</button>
      </div>
    );
  return (
    <div className="block-editor">
      <div className="block-heading">
        <Icon style={{ color }} />
        <div>
          <h3>{name}</h3>
          <code>{n.id}</code>
        </div>
        <button
          className="plain"
          aria-label="Close node settings"
          onClick={() => ed.choose(undefined)}
        >
          <X />
        </button>
      </div>
      <p>{description}</p>
      {n.field && (
        <label>
          Compare field
          <select
            value={n.field}
            onChange={(e) => {
              const field = e.target.value as Field;
              ed.mutate(n.id, { field, value: fields[field][1][0] || "" });
            }}
          >
            {Object.entries(fields).map(([k, [label]]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <PickValue ed={ed} />
      {ports(n.kind).map((port) => (
        <label key={port} className="connect-line">
          <span>{title(port)} output</span>
          <select
            aria-label={title(port) + " output"}
            value={
              graph.edges.find((e) => e.source === n.id && e.port === port)
                ?.target ?? ""
            }
            onChange={(e) =>
              ed.connect({ source: n.id, port, target: e.target.value })
            }
          >
            <option value="">Unconnected</option>
            {graph.nodes
              .filter((b) => b.id !== n.id && b.kind !== "start")
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {catalog[b.kind][0]} · {b.id}
                </option>
              ))}
          </select>
        </label>
      ))}
      {n.kind !== "finish" && (
        <button onClick={() => ed.palette(true)}>
          <Plus />
          Insert after this node
        </button>
      )}
      {n.kind !== "start" && (
        <div className="inline">
          <button onClick={ed.duplicate}>
            <Copy />
            Duplicate
          </button>
          <button className="delete-step" onClick={ed.drop}>
            <Trash2 />
            Remove
          </button>
        </div>
      )}
    </div>
  );
}

export function Palette({ ed }: { ed: Editor }) {
  const [side, change] = useState<Port>("yes");
  const [q, search] = useState("");
  const branch = ed.node?.kind === "condition";
  const existing =
    ed.node &&
    ed.graph.edges.find(
      (i) => i.source === ed.node?.id && i.port === (branch ? side : "next"),
    );
  return (
    <aside className="component-shelf">
      <div className="between">
        <h3>Insert a step</h3>
        <button
          aria-label="Close step picker"
          className="plain"
          onClick={() => ed.palette(false)}
        >
          <X />
        </button>
      </div>
      <p>
        {ed.node
          ? ed.node.kind === "finish"
            ? "Before the finish node."
            : "After " + catalog[ed.node.kind][0] + "."
          : "After the start node."}{" "}
        {existing ? "The current path will reconnect." : ""}
      </p>
      {branch && (
        <label>
          Path
          <select value={side} onChange={(e) => change(e.target.value as Port)}>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </label>
      )}
      <input
        type="search"
        aria-label="Find step"
        placeholder="Search steps"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      {keys
        .filter(
          (k) =>
            k !== "start" &&
            catalog[k][0].toLowerCase().includes(q.toLowerCase()),
        )
        .map((k) => {
          const [label, Icon, color] = catalog[k];
          return (
            <button
              key={k}
              aria-label={"Insert " + label}
              className="insert-step"
              disabled={
                k === "finish" &&
                (!!existing ||
                  ed.node?.kind === "finish" ||
                  (!ed.node &&
                    ed.graph.edges.some((e) =>
                      ed.graph.nodes.some(
                        (n) => n.kind === "start" && n.id === e.source,
                      ),
                    )))
              }
              onClick={() => ed.add(k, branch ? side : undefined)}
            >
              <Icon style={{ color }} />
              <span>{label}</span>
              <Plus />
            </button>
          );
        })}
    </aside>
  );
}
function equivalent(type: string) {
  const names: Record<string, string> = {
    manualTrigger: "Manual input",
    webhook: "Incoming webhook",
    if: "Condition",
    set: "Map field",
    scheduleTrigger: "Scheduled input",
    wait: "Wait",
    merge: "Parallel reads + join",
    agent: "Saved agent",
    httpRequest: "Check services (loopback only)",
  };
  return Object.hasOwn(names, type) ? names[type] : undefined;
}
export function Test({ ed }: { ed: Editor }) {
  const { trace, data, current, step, highlight, external } = ed;
  if (external)
    return (
      <div className="empty-flow">
        <Workflow />
        <b>{external.source} graph</b>
        <p>
          {Object.values(external.labels).filter((t) => equivalent(t)).length}{" "}
          of {Object.keys(external.labels).length} steps have a similar Relay
          step. Select a node to see the suggested mapping.
        </p>
        <p>
          Read-only structure. This file stays in the browser. Parameters,
          prompts, connection secrets and executable code are excluded.
        </p>
        <button onClick={ed.returnToFlow}>Return to Relay flow</button>
      </div>
    );
  if (ed.report) return <Coverage ed={ed} result={ed.report} />;
  if (data && !data.cases.length && !ed.query)
    return (
      <div className="empty-flow">
        <Workflow />
        <b>Ready for the first enquiry</b>
        <p>
          Save the flow now or connect an intake source. A preview uses the
          latest evidence from this workspace.
        </p>
        <button onClick={ed.connectIntake}>Open connections</button>
      </div>
    );
  return (
    <div className="flow-test">
      <label>
        Test enquiry
        <input
          aria-label="Search test enquiries"
          placeholder="Find an enquiry ID"
          maxLength={80}
          value={ed.query}
          onChange={(e) => ed.filter(e.target.value)}
        />
      </label>
      <select
        disabled={!data?.cases.length}
        value={current?.id ?? ""}
        onChange={(e) => ed.pick(Number(e.target.value))}
        aria-label="Test enquiry"
      >
        <option disabled value="">
          {!data
            ? "Loading enquiries…"
            : data.cases.length
              ? "Select an enquiry…"
              : "No matching enquiries"}
        </option>
        {data?.cases.map((c) => (
          <option key={c.id} value={c.id}>
            {c.key} · {title(c.status)}
          </option>
        ))}
      </select>
      {current && (
        <div className="case-line between">
          <code>{current.branch}</code>
          <Tag status={current.status as Parameters<typeof Tag>[0]["status"]} />
        </div>
      )}
      <button
        className={trace ? "" : "primary"}
        disabled={!current || !!ed.busy}
        onClick={ed.preview}
      >
        {ed.busy === "preview" ? (
          <LoaderCircle className="spin" />
        ) : (
          <CirclePlay />
        )}
        Preview path
      </button>
      {!trace && <BatchActions ed={ed} />}
      {!trace ? (
        <div className="preview-tip">
          <Route />
          <b>Follow the decision</b>
          <p>
            Preview visits each step with the selected case. Only an approved
            run changes the incident board.
          </p>
        </div>
      ) : (
        <>
          <div className="step-head between">
            <b>
              {trace.id ? "Run #" + trace.id : "Preview"} · {trace.steps.length}{" "}
              steps
            </b>
            <div className="inline">
              <button
                className="plain"
                aria-label="Previous step"
                onClick={() => highlight((step ?? trace.steps.length) - 1)}
                disabled={step === 0}
              >
                <ChevronLeft />
              </button>
              <button
                aria-label="Next step"
                className="plain"
                onClick={() => highlight((step ?? -1) + 1)}
                disabled={step === trace.steps.length - 1}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
          <ol className="flow-steps">
            {trace.steps.map((s, i) => {
              const [label, Icon, color] = catalog[s.kind];
              return (
                <li key={s.id}>
                  <button
                    aria-label={"Inspect step " + (i + 1)}
                    onClick={() => highlight(step === i ? undefined : i)}
                    aria-pressed={step === i}
                    style={{ "--tint": color } as CSSProperties}
                  >
                    <Icon />
                    <div>
                      <b>
                        {label}
                        {s.port && s.port !== "next" && " · " + title(s.port)}
                      </b>
                      <small>{s.detail}</small>
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="stage-outcome">
            <ShieldCheck />
            {trace.blocked
              ? "Blocked · no changes"
              : trace.id
                ? "Applied · " +
                  trace.effects +
                  " local change" +
                  (trace.effects === 1 ? "" : "s")
                : trace.effects +
                  " proposed local change" +
                  (trace.effects === 1 ? "" : "s")}
          </div>
          {trace.ticket && ed.write && (
            <button
              className="primary"
              disabled={!!ed.busy}
              onClick={() => ed.confirm.current?.showModal()}
            >
              <CheckCheck />
              Review changes
            </button>
          )}
          <BatchActions ed={ed} />
        </>
      )}
    </div>
  );
}

function Saved({ s, ed }: { s: Selection; ed: Editor }) {
  const [version, v] = useState(s.version);
  return (
    <article className="saved-flow">
      <b>{s.name}</b>
      <small>
        Latest · v{s.version} · {stamp(s.updated_at)}
      </small>
      <div className="between">
        <select
          aria-label={"Version of " + s.name}
          value={version}
          onChange={(e) => v(Number(e.target.value))}
        >
          {Array.from({ length: Math.min(s.version, 200) }, (_, i) => (
            <option key={i} value={s.version - i}>
              v{s.version - i}
            </option>
          ))}
        </select>
        <button
          aria-label={"Load " + s.name}
          onClick={() => ed.open(s.id, version)}
        >
          Open <ArrowUpRight />
        </button>
      </div>
    </article>
  );
}
export function SavedList({ ed }: { ed: Editor }) {
  return (
    <div className="saved-list">
      <h3>Flow library</h3>
      {!ed.data?.flows.length && (
        <p>Save a flow to keep each editable version in this workspace.</p>
      )}
      {ed.data?.flows.map((s) => (
        <Saved key={s.id + "-" + s.version} ed={ed} s={s} />
      ))}
    </div>
  );
}
export function RunList({ ed }: { ed: Editor }) {
  return (
    <div className="saved-list">
      <h3>Recent runs</h3>
      {!ed.data?.runs.length && (
        <p>
          Approved runs will appear here with the graph and exact step results.
        </p>
      )}
      {ed.data?.runs.map((run) => (
        <button
          key={run.id}
          onClick={() => ed.openRun(run.id)}
          className="saved-run"
          aria-label={"Open run " + run.id}
        >
          <span>
            <b>
              #{run.id} · {run.name}
            </b>
            <small>
              {run.key} · revision {run.revision}
            </small>
            <small>
              {run.actor} · {stamp(run.created)}
            </small>
          </span>
          <ArrowUpRight />
        </button>
      ))}
    </div>
  );
}
