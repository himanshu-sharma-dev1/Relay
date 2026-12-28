import { useState } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  X,
  ClipboardList,
  Radio,
  CircleDot,
} from "lucide-react";
import { clock, heading, stamp, title, labels } from "../api";
import { Tag } from "../Identity";
import { colors } from "../monitor/model";
import {
  describe,
  duration,
  type Handoff,
  type Pulse,
  type Stage,
} from "./model";

type Props = {
  data: Pulse;
  current: Handoff;
  inspect?: Stage;
  close: () => void;
  select: (id: number) => void;
  open: () => void;
};
function NodePanel({
  current: r,
  inspect: stage,
  close,
  open,
}: Props & { inspect: Stage }) {
  const d = describe(stage, r);
  const fields: Record<Stage, [string, string][]> = {
    source: [
      ["Reference", r.key],
      ["Requested branch", title(r.branch)],
      ["Submitted", stamp(r.submitted)],
    ],
    ledger: [
      ["Enquiry", r.key],
      ["Branch", title(r.branch)],
      r.reader === "Fielddesk"
        ? ["Expected return", "1 reviewed draft"]
        : ["Expected jobs", "1 with an owner"],
    ],
    workflow: [
      ["Last attempt", title(r.attempt || "No report")],
      ["Evidence age", duration(r.age)],
      ["Outcome", labels[r.status]],
    ],
    crm: [
      ["Adapter", r.reader || "Awaiting read"],
      ["Read latency", r.latency == null ? "Unmeasured" : r.latency + " ms"],
      ["Checked", stamp(r.checked)],
    ],
    verify: [
      ["Decision", labels[r.status]],
      ["Revision", String(r.revision)],
      ["At check", duration(r.age)],
    ],
    result: [
      ["Outcome", labels[r.status]],
      ["Operator", r.owner || "Unassigned"],
      ["Priority", title(r.priority || "None")],
      ["Response due", stamp(r.due)],
    ],
  };
  return (
    <div className="node-inspector">
      <div className="between">
        <h3>
          <ClipboardList />
          Stage inspector
        </h3>
        <button className="plain" aria-label="Close inspector" onClick={close}>
          <X />
        </button>
      </div>
      <div className="node-focus">
        <code>{r.key}</code>
        <h2>{d.name}</h2>
        <Tag status={r.status} />
        <p>{d.summary}</p>
      </div>
      <dl>
        {fields[stage].map(([name, value]) => (
          <div className="between" key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <button className="open-trace" onClick={open}>
        Open case evidence
        <ArrowUpRight />
      </button>
    </div>
  );
}
export default function Trace(props: Props) {
  const { data, current, select, inspect } = props;
  const [risk, filter] = useState(false);
  if (inspect) return <NodePanel {...props} inspect={inspect} />;
  const rows = risk ? data.items.filter((i) => i.priority) : data.items;
  return (
    <>
      <div className="between trace-label">
        <h3>
          <Radio />
          Recent handoffs
        </h3>
        <button
          className="plain"
          aria-pressed={risk}
          onClick={() => filter(!risk)}
        >
          <CircleDot />
          {risk ? "Incidents" : "All"}
        </button>
      </div>
      <div className="trace-feed">
        {rows.map((r) => (
          <button
            className="trace-link"
            key={r.id}
            aria-current={r.id === current.id}
            aria-label={"Trace " + r.key}
            onClick={() => select(r.id)}
          >
            <span
              className="trace-pin"
              style={{ backgroundColor: colors[r.status] }}
            />
            <span className="trace-title">
              <code>{r.key}</code>
              <b>{heading(r)}</b>
            </span>
            <span className="trace-mark">
              <time>{clock(r.at)}</time>
              <span style={{ color: colors[r.status] }}>
                {labels[r.status]}
              </span>
            </span>
          </button>
        ))}
        {!rows.length && (
          <p className="hint">No open incidents in this sample.</p>
        )}
      </div>
      <button className="open-trace" onClick={props.open}>
        Open selected case
        <ChevronRight />
      </button>
    </>
  );
}
