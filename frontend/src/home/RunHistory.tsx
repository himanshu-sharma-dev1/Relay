import { useState } from "react";
import { Activity, ArrowUpRight, Coins, MessagesSquare } from "lucide-react";
import { asScope } from "../projects/scope";
import { kinds } from "../workbench/shared";
import type { PageProps } from "../operations/shared";
import { duration, runName, summary } from "../observe/metrics";
import { outcome, price } from "../projects/types";
import type { WorkspaceSnapshot } from "./snapshot";

export default function RunHistory({
  desk,
  data,
}: PageProps & { data: WorkspaceSnapshot }) {
  const [selected, pick] = useState<number>();
  const rows = data.runs.slice(0, 40).reverse();
  const run = rows.find((r) => r.id === selected) ?? rows.at(-1);
  const stats = summary(rows);
  const peak = Math.max(1, ...rows.map((r) => r.ms));
  return (
    <section className="aw-panel aw-observe">
      <header>
        <h3>
          <Activity />
          Execution history
        </h3>
        {run ? (
          <button onClick={() => desk.go("traces")}>
            {data.totals.runs === 1
              ? "Explore 1 run"
              : "Explore all " + data.totals.runs + " runs"}{" "}
            <ArrowUpRight />
          </button>
        ) : (
          <small>
            Shared calls today · {data.budget.used} / {data.budget.limit}
          </small>
        )}
      </header>
      <div className="aw-filter">
        <select
          aria-label="History task"
          value={desk.task}
          onChange={(e) => desk.selectTask(asScope(e.target.value))}
        >
          <option value="">All tasks</option>
          {Object.entries(kinds).map(([id, label]) => (
            <option key={id} value={id}>
              {label} ({data.byTask[id]?.count ?? 0})
            </option>
          ))}
        </select>
        {desk.task && (
          <button onClick={() => desk.selectTask("")}>Reset</button>
        )}
        {run && data.totals.unreviewed > 0 && (
          <button onClick={() => desk.jump("traces", "review")}>
            <MessagesSquare /> Rate answers · {data.totals.unreviewed} unrated
          </button>
        )}
      </div>
      {run && (
        <div className="aw-metrics">
          <div>
            <small>Checks passed</small>
            <b>{rows.length ? stats.passed + " / " + rows.length : "—"}</b>
          </div>
          <div>
            <small>p95 latency</small>
            <b>{stats.p95 == null ? "—" : duration(stats.p95)}</b>
          </div>
          <button onClick={() => desk.jump("traces", "cost")}>
            <small>
              Est. spend <Coins />
            </small>
            <b>{stats.priced ? "$" + stats.cost.toFixed(5) : "—"}</b>
          </button>
          <div>
            <small>Shared daily calls</small>
            <b>
              {data.budget.used} / {data.budget.limit}
            </b>
          </div>
        </div>
      )}
      {run ? (
        <>
          <div className="aw-chart" aria-label="Run duration by execution">
            {rows.map((r) => (
              <button
                key={r.id}
                aria-label={"Select run " + r.id}
                aria-pressed={r.id === run.id}
                title={"#" + r.id + " · " + runName(r) + " · " + duration(r.ms)}
                onClick={() => pick(r.id)}
                onFocus={() => pick(r.id)}
              >
                <i
                  className={r.passed ? "ok" : "hold"}
                  style={{ height: Math.max(4, (100 * r.ms) / peak) + "%" }}
                />
              </button>
            ))}
          </div>
          <div className="aw-legend">
            <small>
              Last {rows.length} runs · {stats.priced} fully priced
            </small>
            <small>
              <i className="ok" />
              Passed <i className="hold" />
              Held or failed
            </small>
          </div>
          <button
            className="aw-selection"
            onClick={() => desk.jump("traces", run.id, desk.task)}
          >
            <span>
              <b>
                #{run.id} · {runName(run)}
              </b>
              <small>
                {run.source} · {duration(run.ms)} · {price(run)}
              </small>
            </span>
            <span className={run.passed ? "aw-pass" : "aw-hold"}>
              {outcome(run)}
            </span>
            <ArrowUpRight />
          </button>
        </>
      ) : (
        <div className="aw-first">
          <Activity />
          <h3>
            {desk.task
              ? "No runs for " + kinds[desk.task]
              : "Preview a task before running it"}
          </h3>
          <p>
            Inspect the input for free. A run adds its output, checks, duration
            and token usage here.
          </p>
          <button
            aria-label="Choose a task to inspect"
            onClick={() =>
              desk.task === "assistant"
                ? desk.go("agents")
                : desk.jump("projects", desk.task || "support")
            }
          >
            {desk.task === "assistant"
              ? "Open Agent studio"
              : "Open " + kinds[desk.task || "support"]}
          </button>
        </div>
      )}
      <small>
        {data.configured ? "Configured · " + data.provider : "Setup required"} ·
        Daily calls include other tools.
      </small>
    </section>
  );
}
