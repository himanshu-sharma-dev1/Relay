import { useState } from "react";
import {
  Gauge,
  Timer,
  Hourglass,
  ShieldAlert,
  MoveRight,
  GitCommitHorizontal,
  Pin,
  ArrowUpRight,
} from "lucide-react";
import { stamp } from "../api";
import {
  duration,
  percentile,
  state,
  tone,
  failed,
  key,
  type Attempt,
} from "./data";

export function History({
  items,
  selected,
  open,
}: {
  items: Attempt[];
  selected?: number;
  open: (id: number) => void;
}) {
  const [hover, focus] = useState<number>();
  const done = items.filter((i) => i.state === "completed");
  const pass = done.filter((i) => i.conclusion === "success").length;
  const visible = items.slice(0, 50).reverse();
  const max = Math.max(1, ...visible.map((i) => i.duration || 0));
  const active =
    visible.find((i) => i.id === hover) ??
    visible.find((i) => i.id === selected) ??
    visible.at(-1);
  const p95 = percentile(visible, 0.95);
  const stats = [
    [
      Gauge,
      "Pass rate",
      done.length ? Math.round((100 * pass) / done.length) + "%" : "—",
      pass + " of " + done.length + " completed",
    ],
    [
      ShieldAlert,
      "Failed attempts",
      items.filter(failed).length,
      items.filter((i) => failed(i) && i.review === "new").length +
        " unreviewed",
    ],
    [
      Timer,
      "Median runtime",
      duration(percentile(items, 0.5)),
      "Completed attempts",
    ],
    [
      Hourglass,
      "Longest wait",
      duration(
        items.some((i) => i.queue !== null)
          ? Math.max(...items.map((i) => i.queue ?? 0))
          : null,
      ),
      "Created to start",
    ],
  ] as const;
  return (
    <section className="run-overview">
      <div className="build-metrics">
        {stats.map(([Icon, label, value, desc]) => (
          <div key={label}>
            <small>
              <Icon />
              {label}
            </small>
            <strong>{value}</strong>
            <span>{desc}</span>
          </div>
        ))}
      </div>
      <div className="run-chart">
        <div className="between">
          <h3>Runtime history</h3>
          {active && (
            <span className="run-hover" style={{ color: tone(active) }}>
              {key(active)} · {state(active)} · {duration(active.duration)}
            </span>
          )}
        </div>
        <div className="history-grid">
          {p95 !== null && (
            <div
              className="run-threshold"
              style={{ bottom: (p95 / max) * 80 + "%" }}
            >
              <span>p95 · {duration(p95)}</span>
            </div>
          )}
          {visible.map((i) => (
            <button
              aria-label={"Locate run " + key(i)}
              key={i.id}
              aria-pressed={selected === i.id}
              onClick={() => open(i.id)}
              onMouseEnter={() => focus(i.id)}
              onMouseLeave={() => focus(undefined)}
              onFocus={() => focus(i.id)}
              onBlur={() => focus(undefined)}
            >
              <i
                style={{
                  height: Math.max(5, (80 * (i.duration ?? 0)) / max) + "%",
                  backgroundColor: tone(i),
                }}
              />
            </button>
          ))}
        </div>
        <div className="chart-foot between">
          <span>Oldest</span>
          <span>
            <MoveRight /> Last {visible.length} attempts
          </span>
          <span>Latest</span>
        </div>
      </div>
    </section>
  );
}
export function AttemptList({
  rows,
  current,
  open,
  pin,
  pinned,
}: {
  rows: Attempt[];
  current?: number;
  open: (id: number) => void;
  pin: (id?: number) => void;
  pinned?: number;
}) {
  return (
    <section className="runs-table">
      <div className="run-columns">
        <span>Workflow</span>
        <span>Branch / SHA</span>
        <span>Result</span>
        <span>Time</span>
        <span />
      </div>
      {!rows.length && <p>No attempts match these filters.</p>}
      {rows.map((row) => (
        <div
          className="run-entry"
          key={row.id}
          data-picked={current === row.id}
        >
          <button
            className="run-row"
            aria-label={"Inspect run " + key(row)}
            aria-pressed={current === row.id}
            onClick={() => open(row.id)}
          >
            <div>
              <b>
                <span style={{ color: tone(row) }}>●</span>
                {key(row)} {row.workflow}
              </b>
              <small>{stamp(row.created)}</small>
            </div>
            <div>
              <b>{row.branch}</b>
              <code>
                <GitCommitHorizontal />
                {row.sha.slice(0, 7)}
              </code>
            </div>
            <div>
              <b style={{ color: tone(row) }}>{state(row)}</b>
              <small>{row.review === "new" ? row.event : row.review}</small>
            </div>
            <code>{duration(row.duration)}</code>
            <ArrowUpRight />
          </button>
          <button
            className="plain run-pin"
            title={
              pinned === row.id
                ? "Remove baseline"
                : "Pin as comparison baseline"
            }
            aria-label={"Pin run " + key(row)}
            aria-pressed={pinned === row.id}
            onClick={() => pin(pinned === row.id ? undefined : row.id)}
          >
            <Pin />
          </button>
        </div>
      ))}
    </section>
  );
}
