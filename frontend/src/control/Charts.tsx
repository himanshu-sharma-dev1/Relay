import { useState, type CSSProperties } from "react";
import { Activity, BarChart3 } from "lucide-react";
import { attempts, colors } from "../monitor/model";
import { labels, title, type Status, type Criteria } from "../api";
import type { Handoff, Pulse } from "./model";
import { duration, rate } from "./model";

const columns: Status[] = [
  "verified",
  "pending",
  "mismatch",
  "missing",
  "duplicate",
  "unknown",
];
export type Open = (filters: Partial<Criteria>) => void;

export function Heatmap({ data, drill }: { data: Pulse; drill: Open }) {
  const [by, group] = useState<"branch" | "attempt">("attempt");
  const key = (r: Handoff) =>
    by === "branch" ? r.branch : r.attempt || "unreported";
  const names = Array.from(new Set(data.items.map(key)))
    .sort()
    .sort((a, b) => Number(b === "success") - Number(a === "success"));
  const peak = Math.max(
    1,
    ...names.flatMap((n) =>
      columns.map(
        (status) =>
          data.items.filter((f) => key(f) === n && f.status === status).length,
      ),
    ),
  );
  return (
    <div className="heat-view">
      <div className="between">
        <span>Last {data.items.length} handoffs</span>
        <select
          aria-label="Group heatmap"
          value={by}
          onChange={(e) => group(e.target.value as typeof by)}
        >
          <option value="attempt">By attempt</option>
          <option value="branch">By branch</option>
        </select>
      </div>
      <div className="heat-scroll">
        <div className="heat-grid">
          <small>{title(by)}</small>
          {columns.map((s) => (
            <small key={s}>{labels[s]}</small>
          ))}
          {names.flatMap((n) => {
            const rows = data.items.filter((f) => key(f) === n);
            const label = by === "branch" ? title(n) : attempts[n] || title(n);
            return [
              <b key={"g-" + n}>{label}</b>,
              ...columns.map((s) => {
                const count = rows.filter((r) => r.status === s).length;
                return (
                  <button
                    key={n + "-" + s}
                    title={label + " → " + labels[s] + " · " + count}
                    aria-label={label + " and " + labels[s] + " " + count}
                    disabled={!count}
                    style={
                      {
                        "--heat": colors[s],
                        "--ink-strength": 10 + (count / peak) * 85 + "%",
                      } as CSSProperties
                    }
                    onClick={() =>
                      drill({
                        status: s,
                        ...(by === "branch"
                          ? { branch: n }
                          : { q: "attempt:" + n }),
                      })
                    }
                  >
                    {count || "·"}
                  </button>
                );
              }),
            ];
          })}
        </div>
      </div>
      <small className="heat-key">
        Each cell counts matching handoffs. Select one to open all matching
        records.
      </small>
    </div>
  );
}
export function Timings({
  data,
  select,
}: {
  data: Pulse;
  select: (id: number) => void;
}) {
  const [metric, change] = useState("age");
  const byAge = metric === "age";
  const value = (r: Handoff) => (byAge ? r.age : r.latency!);
  const items = data.items
    .filter((i) => byAge || i.latency !== null)
    .slice(0, 48)
    .reverse();
  const scale = Math.max(byAge ? 340 : 1, ...items.map(value)) * 1.05;
  const values = items.map(value).sort((a, b) => a - b);
  const p95 = values[Math.ceil(values.length * 0.95) - 1];
  const [index, hover] = useState<number>();
  const row = items[index ?? items.length - 1] ?? items.at(-1);
  const time = (v: number) => (byAge ? duration(v) : v + " ms");
  return (
    <div className="heat-view timing-view">
      <div className="between">
        <span>{items.length ? "p95 · " + time(p95) : "No samples"}</span>
        <select
          aria-label="Timing metric"
          value={metric}
          onChange={(e) => change(e.target.value)}
        >
          <option value="age">Age at check</option>
          <option value="latency">Read latency</option>
        </select>
      </div>
      {items.length ? (
        <>
          <div className="timing-bars">
            {byAge && (
              <span
                className="threshold"
                style={{ bottom: (300 / scale) * 100 + "%" }}
              >
                5 min
              </span>
            )}
            {items.map((r, i) => (
              <button
                key={r.id}
                aria-label={r.key + " " + time(value(r))}
                onFocus={() => hover(i)}
                onMouseEnter={() => hover(i)}
                onClick={() => select(r.id)}
              >
                <i
                  style={{
                    height: Math.max(2, (100 * value(r)) / scale) + "%",
                    background: colors[r.status],
                  }}
                />
              </button>
            ))}
          </div>
          <div className="between timing-key">
            <small>Oldest</small>
            <b>{row && row.key + " · " + time(value(row))}</b>
            <small>Newest</small>
          </div>
          <small className="heat-key">
            {byAge
              ? "Elapsed time from submission to the evidence clock."
              : "Measured destination reads only."}{" "}
            Select a bar to inspect its path.
          </small>
        </>
      ) : (
        <div className="empty">
          <Activity />
          No timed destination reads yet. Run a handoff or a live check to
          collect latency.
        </div>
      )}
    </div>
  );
}

function Spark({
  items,
  mode,
}: {
  items: Handoff[];
  mode: "age" | "unknown" | "alert";
}) {
  const series = items.slice(0, 24).reverse();
  const values = series.map((i) =>
    mode === "age"
      ? i.age
      : mode === "unknown"
        ? Number(i.status === "unknown")
        : Number(!!i.priority),
  );
  const max = Math.max(1, ...values);
  if (!values.length) return <BarChart3 />;
  return (
    <svg className="spark" viewBox="0 0 82 34" aria-hidden="true">
      {values.map((v, i) => (
        <rect
          key={i}
          x={(i * 82) / values.length}
          y={32 - (28 * v) / max}
          width={Math.max(1, 82 / values.length - 2)}
          height={2 + (28 * v) / max}
          rx={1}
          fill="currentColor"
          opacity={v ? 0.88 : 0.28}
        />
      ))}
    </svg>
  );
}
export function Instruments({
  data,
  drill,
  board,
}: {
  data: Pulse;
  drill: Open;
  board: () => void;
}) {
  const verified = data.counts.verified;
  const arc = data.total ? verified / data.total : 0;
  return (
    <div className="instruments">
      <button onClick={() => drill({})}>
        <small>Enquiries</small>
        <strong>{data.total}</strong>
        <span>{data.recorded} workflow events</span>
        <Spark items={data.items} mode="age" />
      </button>
      <button onClick={() => drill({ status: "verified" })}>
        <small>Verified</small>
        <strong>{rate(verified, data.total)}</strong>
        <span>
          {verified} of {data.total} handoffs
        </span>
        <svg className="meter" viewBox="0 0 52 52" aria-hidden="true">
          <circle
            cx={26}
            cy={26}
            r={20}
            fill="none"
            stroke="var(--strong)"
            strokeWidth={5}
          />
          <circle
            cx={26}
            cy={26}
            r={20}
            fill="none"
            stroke="currentColor"
            strokeWidth={5}
            pathLength={100}
            strokeLinecap="round"
            strokeDasharray={100 * arc + " 100"}
            transform="rotate(-90 26 26)"
          />
          <path
            d="M19 26l5 5 10-11"
            stroke="currentColor"
            strokeWidth="2.1"
            fill="none"
          />
        </svg>
      </button>
      <button onClick={board}>
        <small>Open incidents</small>
        <strong>{data.open}</strong>
        <span>
          {data.critical} critical · {data.overdue} overdue
        </span>
        <Spark items={data.items} mode="alert" />
      </button>
      <button onClick={() => drill({ status: "unknown" })}>
        <small>Unknown results</small>
        <strong>{data.counts.unknown}</strong>
        <span>{data.checks} total checks</span>
        <Spark items={data.items} mode="unknown" />
      </button>
    </div>
  );
}
