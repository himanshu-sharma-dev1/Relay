import { useState } from "react";
import {
  ArrowUpRight,
  AlarmClock,
  Download,
  Users,
  ScanSearch,
  Printer,
} from "lucide-react";
import { Page, useData, openCase, type PageProps } from "../operations/shared";
import { Tag } from "../Identity";
import { stamp, heading, title } from "../api";
import { brief, type Monitor, type Drill } from "./model";
import FlowMap from "./FlowMap";
import "./monitor.css";

function Metrics({
  data,
  drill,
  local,
}: {
  data: Monitor;
  drill: Drill;
  local: boolean;
}) {
  const verified = data.flows.reduce(
    (n, f) => n + (f.status === "verified" ? f.count : 0),
    0,
  );
  const rate = data.total
    ? Math.round((100 * verified) / data.total) + "%"
    : "—";
  return (
    <div className="monitor-metrics">
      <button onClick={() => drill({})}>
        <span>Enquiries</span>
        <strong>{data.total}</strong>
        <small>Distinct source IDs</small>
      </button>
      <button onClick={() => drill({ status: "verified" })}>
        <span>Verified</span>
        <strong>{rate}</strong>
        <small>
          {verified} {local ? "matching drafts" : "matching, assigned jobs"}
        </small>
      </button>
      <button onClick={() => drill({ status: "review", q: "attempt:success" })}>
        <span>Silent failures</span>
        <strong>{data.silent}</strong>
        <small>
          {local
            ? "Checks passed, return missing"
            : "Success reported, job failed checks"}
        </small>
      </button>
      <button
        onClick={() => drill({ status: "verified", q: "attempt:warning" })}
      >
        <span>Verified after warnings</span>
        <strong>{data.warnings}</strong>
        <small>
          {local
            ? "Warning on a later run, receipt verified"
            : "Timeout or error, job confirmed"}
        </small>
      </button>
    </div>
  );
}
function Deadlines({
  data,
  desk,
  drill,
}: PageProps & { data: Monitor; drill: Drill }) {
  const work = data.work;
  if (!work)
    return (
      <section className="panel">
        <h3>
          <AlarmClock />
          Historical snapshot
        </h3>
        <p>
          As of {stamp(data.time)}. Response targets are only calculated for
          active workspaces and simulations.
        </p>
      </section>
    );
  return (
    <section className="panel deadlines">
      <div className="between">
        <h3>
          <AlarmClock />
          Next responses
        </h3>
        <button className="plain" onClick={() => desk.go("board")}>
          Board
          <ArrowUpRight />
        </button>
      </div>
      <div className="response-summary">
        <span>{work.open - work.acknowledged} awaiting a response</span>
        <button
          className={"plain" + (work.overdue ? " late" : "")}
          onClick={() => drill({ q: "sla:overdue" })}
        >
          {work.overdue} overdue
        </button>
      </div>
      {data.next.map((item) => {
        const mins = Math.ceil(
          (Date.parse(item.due) - Date.parse(data.time)) / 60000,
        );
        return (
          <button
            className="response-case"
            onClick={() => openCase(desk, item.key, item.id)}
            key={item.id}
          >
            <span>
              <code>{item.key}</code>
              <b>{heading(item)}</b>
            </span>
            <span>
              <small className={"priority " + item.priority}>
                {title(item.priority)}
              </small>
              <code className={mins <= 0 ? "late" : ""}>
                {Math.abs(mins)}m {mins <= 0 ? "late" : "left"}
              </code>
            </span>
          </button>
        );
      })}
      {!data.next.length && (
        <p>No outstanding response deadlines in this view.</p>
      )}
    </section>
  );
}
function Breakdown({ data, drill }: { data: Monitor; drill: Drill }) {
  return (
    <>
      <section className="panel monitor-reasons">
        <h3>
          <ScanSearch />
          Findings
        </h3>
        {data.reasons.map((r) => (
          <button
            key={r.reason}
            onClick={() => drill({ q: "reason:" + r.reason, status: r.status })}
          >
            <Tag status={r.status} />
            <span>{r.reason}</span>
            <b>{r.count}</b>
            <ArrowUpRight />
          </button>
        ))}
        {!data.reasons.length && (
          <p>No exceptions or uncertain reads in this period.</p>
        )}
      </section>
      {data.work && (
        <section className="panel monitor-owners">
          <h3>
            <Users />
            Open workload
          </h3>
          <p>
            {data.work.critical} critical · {data.work.acknowledged}{" "}
            acknowledged
          </p>
          {data.owners.map((o) => (
            <button
              key={o.owner}
              onClick={() => drill({ q: "assigned:" + o.owner })}
            >
              <span className="between">
                <b>{o.owner || "Unassigned"}</b>
                <code>
                  {o.overdue > 0 ? o.overdue + " late / " : ""}
                  {o.count}
                </code>
              </span>
              <span className="load-bar">
                <i
                  style={{
                    width: (o.count / (data.work?.open || 1)) * 100 + "%",
                  }}
                />
              </span>
            </button>
          ))}
          {!data.owners.length && <p>No open incidents.</p>}
        </section>
      )}
    </>
  );
}
export default function Overview({ desk }: PageProps) {
  const [period, when] = useState("all"),
    [branch, where] = useState("");
  const { data, error } = useData<Monitor>(
    "overview?" + new URLSearchParams({ period, branch }),
    desk,
  );
  const current =
    data?.branch === branch && data.period === period ? data : undefined;
  const drill: Drill = (options) =>
    desk.go("inbox", { branch, period, ...options });
  const box = desk.box!;
  return (
    <Page
      desk={desk}
      title="Handoff overview"
      error={error}
      loading={!current}
      tools={
        <div className="toolbar monitor-tools">
          <select
            aria-label="Monitor branch"
            value={branch}
            onChange={(e) => where(e.target.value)}
          >
            <option value="">All branches</option>
            {box.branches.map((b) => (
              <option key={b} value={b}>
                {title(b)}
              </option>
            ))}
          </select>
          <select
            aria-label="Monitor period"
            value={period}
            onChange={(e) => when(e.target.value)}
          >
            <option value="all">All time</option>
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>
          <button
            disabled={!current}
            onClick={() => current && brief(current, box.workspace, box.role)}
          >
            <Download />
            Shift brief
          </button>
          <button
            className="icon"
            aria-label="Print overview"
            onClick={() => window.print()}
          >
            <Printer />
          </button>
        </div>
      }
    >
      {current && (
        <div className="relay-overview">
          <div className="print-context">
            {current.branch || "All branches"} · {current.period} ·{" "}
            {stamp(current.time)}
          </div>
          <Metrics
            data={current}
            drill={drill}
            local={box.personal && box.connection === "Fielddesk"}
          />
          <div className="monitor-grid">
            <FlowMap flows={current.flows} drill={drill} />
            <Deadlines data={current} desk={desk} drill={drill} />
            <Breakdown data={current} drill={drill} />
          </div>
          <small className="monitor-stamp">
            {box.snapshotAt ? "Snapshot" : "Updated"} {stamp(current.time)} ·
            Latest evidence for each source ID
          </small>
        </div>
      )}
    </Page>
  );
}
