import { useState } from "react";
import {
  FileDown,
  Inbox,
  Search,
  X,
  SlidersHorizontal,
  ListChecks,
} from "lucide-react";
import type { PageProps } from "../operations/shared";
import { duration } from "../observe/metrics";
import RecordSplit from "../workbench/RecordSplit";
import { saveFile } from "../workbench/shared";
import type { Invocation, Application } from "./data";
import CaptureRequests from "./CaptureRequests";
import RequestDetail from "./RequestDetail";
import {
  matches,
  aggregate,
  groupOf,
  groups,
  diagnostic,
  label,
  type Scope,
} from "./outcomes";
import "./requests.css";

type Props = PageProps & {
  items: Invocation[];
  apps: Application[];
  guide: () => void;
  scoped: boolean;
  scope: Scope;
  change: (next: Scope) => void;
  total: number;
};
export default function Requests({
  desk,
  items,
  apps,
  guide,
  scope,
  change,
  total,
  scoped,
}: Props) {
  const [query, search] = useState("");
  const [filter, select] = useState("");
  const [rule, show] = useState("");
  const [advanced, expand] = useState(false);
  const [capture, start] = useState<number>();
  const slice = aggregate(items);
  const rows = items.filter(
    (row) =>
      (!scope.group || groupOf(row) === scope.group) &&
      matches(row, query, filter) &&
      (!rule || row.failed_checks.includes(rule)),
  );
  const visible = aggregate(rows);
  const active = scope.selected
    ? rows.find((row) => row.id === scope.selected)
    : rows[0];
  const related = active?.destination
    ? rows.filter(
        (x) =>
          x.application === active.application &&
          x.destination?.kind === active.destination?.kind,
      )
    : [];
  const showCases = !!active && capture === active.id && related.length > 0;
  const narrowed = !!(query || filter || scope.group || rule);
  function clear() {
    search("");
    select("");
    show("");
    change({ ...scope, selected: undefined, group: "" });
  }
  function setFilter(value: string) {
    change({ ...scope, selected: undefined });
    select(value);
  }
  function chooseRule(name: string) {
    clear();
    show(rule === name ? "" : name);
  }
  const scopeInfo = scope.days || scope.application;
  return (
    <div className="wb-stack req">
      <section
        className={
          "wb-stack wb-card req-summary" + (advanced ? " req-expanded" : "")
        }
      >
        <div className="wb-row">
          <div>
            <h3>App outcomes</h3>
            <small>
              {total > items.length
                ? "Latest " + items.length + " of " + total
                : total +
                  " client " +
                  (total === 1 ? "request" : "requests")}{" "}
              · {desk.box?.examples ? "Practice data" : "Saved activity"}
            </small>
          </div>
          {items.length > 0 && (
            <button
              className="req-more"
              aria-expanded={advanced}
              onClick={() => expand(!advanced)}
            >
              <SlidersHorizontal />
              {advanced
                ? "Less"
                : query || rule || filter
                  ? "Filtered"
                  : "Filters"}
            </button>
          )}
          {!scoped && (
            <div className="req-controls">
              <select
                aria-label="Application filter"
                value={scope.application}
                onChange={(e) =>
                  change({
                    ...scope,
                    application: e.target.value,
                    selected: undefined,
                    group: "",
                  })
                }
              >
                <option value="">All applications</option>
                {apps.map((app) => (
                  <option value={app.id} key={app.id}>
                    {app.name} · {app.environment}
                  </option>
                ))}
                <option value="unassigned">Unassigned clients</option>
              </select>
              <select
                aria-label="Request period"
                value={scope.days}
                onChange={(e) =>
                  change({
                    ...scope,
                    days: e.target.value,
                    selected: undefined,
                    group: "",
                  })
                }
              >
                <option value="">All time</option>
                <option value="1">Last 24 hours</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
              </select>
            </div>
          )}
        </div>
        {items.length > 0 && (
          <>
            <div className="req-distribution" aria-hidden="true">
              {slice.counts.map(({ key, count }) => (
                <span
                  key={key}
                  style={{
                    background: "var(--" + groups[key].tone + ")",
                    flexGrow: count,
                  }}
                />
              ))}
            </div>
            <div className="req-legend" aria-label="Filter by outcome">
              <button aria-pressed={!scope.group} onClick={clear}>
                All <b>{items.length}</b>
              </button>
              {slice.counts.map(({ key, count }) => (
                <button
                  key={key}
                  aria-pressed={key === scope.group}
                  onClick={() => {
                    clear();
                    change({
                      ...scope,
                      group: scope.group === key ? "" : key,
                      selected: undefined,
                    });
                  }}
                >
                  <i
                    style={{ background: "var(--" + groups[key].tone + ")" }}
                  />
                  {groups[key].label}
                  <b>{count}</b>
                </button>
              ))}
              {slice.disagreements > 0 && (
                <button
                  className="req-score"
                  aria-pressed={filter === "score"}
                  onClick={() => {
                    clear();
                    select(filter === "score" ? "" : "score");
                  }}
                >
                  Judge disagreements <b>{slice.disagreements}</b>
                </button>
              )}
            </div>
            <div className="req-filters">
              <label>
                <Search />
                <input
                  aria-label="Find client requests"
                  type="search"
                  placeholder="Find a request, source or trace"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    change({ ...scope, selected: undefined });
                  }}
                />
              </label>
              <select
                aria-label="Filter client requests"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">All requests</option>
                <option value="read">Receipt read</option>
                <option value="unread">No recorded read</option>
                <option value="replay">Replayed</option>
                <option value="held">Held or unfinished</option>
                <option value="score">Judge ≥ 4, rule failed</option>
                <option value="no-trace">Missing app trace</option>
                <option value="unpriced">Incomplete cost</option>
              </select>
              <button
                disabled={!rows.length}
                onClick={() =>
                  saveFile(
                    "relay-client-outcomes",
                    diagnostic(rows, !!desk.box?.examples),
                  )
                }
                title="Only metrics, rule names and internal numeric links. No prompts, answers or client text identifiers."
              >
                <FileDown />
                Export summary
              </button>
            </div>
            {slice.rules.length > 0 && (
              <div className="req-rules">
                <small>Frequent failures</small>
                {slice.rules.slice(0, 3).map(([name, count]) => (
                  <button
                    key={name}
                    aria-pressed={rule === name}
                    onClick={() => chooseRule(name)}
                  >
                    {name} · {count}
                  </button>
                ))}
                {narrowed && (
                  <button onClick={clear}>
                    <X />
                    Clear filters
                  </button>
                )}
              </div>
            )}
            <div className="req-strip">
              <strong aria-live="polite">{rows.length} shown</strong>
              <span>{visible.traced} with app traces</span>
              <span>
                P95 {visible.p95 == null ? "—" : duration(visible.p95)}
              </span>
              <span>{visible.calls} model calls</span>
              <span title="Only complete run estimates for generation and judging. Client telemetry and retries are excluded.">
                {desk.box?.examples ? "Simulated" : "Estimated"}{" "}
                {visible.estimated_usd == null
                  ? "—"
                  : "$" + visible.estimated_usd.toFixed(6)}{" "}
                · {visible.priced}/{rows.length} priced
              </span>
            </div>
          </>
        )}
      </section>
      {!rows.length ? (
        <section className="wb-card wb-empty">
          <Inbox />
          <h3>
            {items.length || scopeInfo
              ? "No requests match these filters"
              : "No client requests yet"}
          </h3>
          {items.length ? (
            <button onClick={clear}>Show all outcomes</button>
          ) : scopeInfo ? (
            <button
              onClick={() => change({ days: "", application: "", group: "" })}
            >
              Show all requests
            </button>
          ) : (
            <>
              <p>
                Run a published agent from an app. Relay will show the checks,
                later receipt reads and any independently verified returns here.
              </p>
              <button onClick={guide}>See integration guide</button>
            </>
          )}
        </section>
      ) : (
        <RecordSplit
          label="client requests"
          active={showCases ? "cases" : scope.selected}
        >
          <aside className="wb-card wb-list">
            <h3>
              Client requests <small>{rows.length}</small>
            </h3>
            {rows.map((row) => (
              <button
                key={row.id}
                aria-pressed={row.id === active?.id}
                onClick={() => {
                  start(undefined);
                  change({ ...scope, selected: row.id });
                }}
              >
                <span className="req-name">
                  <b>{row.destination?.source ?? row.request_id}</b>
                  <small>
                    {apps.find((x) => x.id === row.application)?.name ??
                      row.client}{" "}
                    · {row.run ? "#" + row.run : "Waiting"}
                  </small>
                  <small
                    style={{
                      color: "var(--" + groups[groupOf(row)].tone + ")",
                    }}
                  >
                    {label(row)}
                  </small>
                </span>
              </button>
            ))}
          </aside>
          {showCases ? (
            <CaptureRequests
              key={related.map((row) => row.id).join("-")}
              desk={desk}
              items={related}
              onClose={() => start(undefined)}
            />
          ) : active ? (
            <>
              {related.length > 0 && (
                <div className="wb-row req-test">
                  <small>Use returns from this app as regression cases</small>
                  <button onClick={() => start(active.id)}>
                    <ListChecks />
                    Create test set
                  </button>
                </div>
              )}
              <RequestDetail
                row={active}
                app={apps.find((a) => a.id === active.application)}
                desk={desk}
              />
            </>
          ) : (
            <section className="wb-card wb-stack">
              <p>The selected request has moved outside the current window.</p>
              <button
                onClick={() =>
                  desk.jump("developer", "invocation-" + scope.selected)
                }
              >
                Open selected request
              </button>
            </section>
          )}
        </RecordSplit>
      )}
    </div>
  );
}
