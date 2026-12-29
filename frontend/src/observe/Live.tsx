import { useEffect, useState, useRef } from "react";
import { Radio, Pause, Play, RefreshCw } from "lucide-react";
import { api, clock } from "../api";
import { RequestState, type PageProps } from "../operations/shared";
import ExternalTraces from "../developer/ExternalTraces";
import type { Application, External } from "../developer/data";
import { kinds, saveFile } from "../workbench/shared";
import { duration } from "./metrics";
import "../developer/client.css";

type Snapshot = {
  items: External[];
  applications: Application[];
  total: number;
  cursor: number;
  changes: number;
  waiting: {
    id: number;
    client: string;
    request_id: string;
    created: string;
  }[];
};
type Filters = Record<string, string>;
function useFeed(query: string, version: number) {
  const [snapshot, show] = useState<Snapshot>(),
    [pending, stage] = useState(0),
    [problem, warn] = useState(""),
    [paused, pause] = useState(false),
    [epoch, reload] = useState(0);
  const previous = useRef({ key: "", cursor: 0 });
  const [ready, setReady] = useState("");
  useEffect(() => {
    const ctrl = new AbortController();
    const key = query + "|" + epoch + "|" + version;
    let cursor: number | undefined =
        paused && previous.current.key === key
          ? previous.current.cursor
          : undefined,
      timer: number;
    let fetching = false;
    async function read() {
      if (document.hidden || fetching || ctrl.signal.aborted) return;
      window.clearTimeout(timer);
      fetching = true;
      try {
        const url =
          "live-traces?" + query + (cursor == null ? "" : "&after=" + cursor);
        const data = await api<Snapshot>(url, undefined, ctrl.signal);
        if (ctrl.signal.aborted) return;
        warn("");
        if (cursor != null && paused) {
          stage(data.changes);
        } else {
          cursor = data.cursor;
          previous.current = { key, cursor };
          setReady(query);
          show((previous) =>
            data.items
              ? data
              : previous
                ? { ...previous, waiting: data.waiting }
                : undefined,
          );
          stage(0);
        }
      } catch (e) {
        if (!ctrl.signal.aborted)
          warn(e instanceof Error ? e.message : "Trace updates interrupted.");
      } finally {
        fetching = false;
        if (!ctrl.signal.aborted) timer = window.setTimeout(read, 2400);
      }
    }
    read();
    document.addEventListener("visibilitychange", read);
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [query, version, paused, epoch]);
  return {
    snapshot: ready === query ? snapshot : undefined,
    applications: snapshot?.applications,
    pending,
    problem,
    paused,
    pause,
    refresh: () => reload((x) => x + 1),
  };
}

function Totals({ items }: { items: External[] }) {
  const sorted = items
    .filter((t) => !t.incomplete)
    .map((t) => t.ms)
    .sort((a, b) => a - b);
  const percentile = (p: number) =>
    sorted.length ? duration(sorted[Math.ceil(sorted.length * p) - 1]) : "—";
  const spans = items.flatMap((t) => t.spans),
    models = spans.filter((s) => s.kind === "model");
  const prices = models.filter((s) => s.usd != null);
  return (
    <div className="app-progress live-totals">
      {[
        [
          "Traces",
          items.length,
          items.filter((t) => t.failed).length + " failed",
        ],
        ["Latency p50", percentile(0.5), sorted.length + " complete timings"],
        [
          "p95 / p99",
          percentile(0.95) + " / " + percentile(0.99),
          items.length - sorted.length + " partial",
        ],
        [
          "Model calls",
          models.length,
          spans.filter((s) => s.error === "transport").length +
            " transport errors",
        ],
        [
          "Est. external cost",
          prices.length
            ? "$" + prices.reduce((sum, s) => sum + (s.usd || 0), 0).toFixed(7)
            : "—",
          prices.length + " of " + models.length + " priced",
        ],
      ].map(([label, value, sub]) => (
        <div key={label}>
          <small>{label}</small>
          <b>{value}</b>
          <small>{sub}</small>
        </div>
      ))}
    </div>
  );
}

export default function Live({ desk }: PageProps) {
  const [filters, set] = useState<Filters>(() => {
    const exact = desk.entry?.match(/^live-(\d+)$/),
      app = desk.entry?.match(/^app-(\d+)$/);
    return { focus: exact?.[1] ?? "", application: app?.[1] ?? "" };
  });
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, x]) => x),
  ).toString();
  const {
    snapshot: data,
    applications,
    pending,
    problem,
    paused,
    pause,
    refresh,
  } = useFeed(query, desk.version);
  const update = (name: string, value: string) => {
    set({ ...filters, [name]: value, focus: "" });
    pause(false);
    desk.remember(name === "application" && value ? "app-" + value : "live");
  };
  const select = (name: string, label: string, options: string[][]) => (
    <label>
      {label}
      <select
        aria-label={label}
        value={filters[name] || ""}
        onChange={(e) => update(name, e.target.value)}
      >
        <option value="">All</option>
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text || id}
          </option>
        ))}
      </select>
    </label>
  );
  const input = (name: string, label: string, number = false) => (
    <label>
      {label}
      <input
        type={number ? "number" : "search"}
        min={number ? 0 : undefined}
        value={filters[name] || ""}
        onChange={(e) => update(name, e.target.value)}
        maxLength={96}
      />
    </label>
  );
  const reset = () => {
    pause(false);
    set({});
    desk.remember("live");
  };
  return (
    <div className="wb-stack">
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <h3>
            <Radio />{" "}
            {problem
              ? "Updates interrupted"
              : paused
                ? "Inspection paused"
                : filters.focus
                  ? "Saved app trace"
                  : "Live from your apps"}
          </h3>
          <div className="wb-row start">
            {!filters.focus && (
              <button disabled={!data} onClick={() => pause(!paused)}>
                {paused ? <Play /> : <Pause />}
                {paused
                  ? pending
                    ? "Show " +
                      pending +
                      (pending === 1 ? " update" : " updates")
                    : "Resume live"
                  : "Pause updates"}
              </button>
            )}
            <button aria-label="Check app traces" onClick={refresh}>
              <RefreshCw />
            </button>
            {data && (
              <button
                disabled={!data.items.length}
                onClick={() => saveFile("app-traces", data.items)}
              >
                Export window
              </button>
            )}
          </div>
        </div>
        {filters.focus ? (
          <button onClick={reset}>Show all app traces</button>
        ) : (
          <>
            <div className="stream-controls">
              {select("application", "Application", [
                ["0", "Unassigned"],
                ...(applications ?? []).map((a) => [
                  String(a.id),
                  a.name + " · " + a.environment,
                ]),
              ])}
              {select(
                "environment",
                "Environment",
                ["development", "test", "staging", "production"].map((v) => [
                  v,
                ]),
              )}
              {select("status", "Outcome", [
                ["complete", "Complete"],
                ["failed", "Failed"],
                ["partial", "Missing spans"],
              ])}
              {select("hours", "Time window", [
                ["1", "Past hour"],
                ["24", "Past day"],
                ["168", "Past week"],
                ["720", "Past month"],
              ])}
              {select("issue", "Signal", [
                ["tool", "Tool failure"],
                ["transport", "HTTP or transport"],
                ["retry", "Retried step"],
                ["check", "Failed check"],
                ["tokens", "High token usage"],
                ["cost", "Cost threshold"],
              ])}
              {["tokens", "cost"].includes(filters.issue) &&
                input(
                  "minimum",
                  filters.issue === "cost" ? "Min. micro USD" : "Min. tokens",
                  true,
                )}
            </div>
            <div className="wb-row">
              <details>
                <summary>Session, model and agent filters</summary>
                <div className="stream-controls">
                  {input("session", "Session ID")}
                  {input("correlation", "Correlation ID")}
                  {input("model", "Model name")}
                  {select("task", "Linked task", Object.entries(kinds))}
                  {input("agent", "Agent name")}
                  {input("version", "Version", true)}
                </div>
              </details>
              <button onClick={reset}>Reset filters</button>
            </div>
          </>
        )}
        {!filters.focus && !!data?.waiting.length && (
          <div className="wb-indent">
            <b>Awaiting receipts for this application</b>
            {data.waiting.map((j) => (
              <button
                key={j.id}
                onClick={() => desk.jump("developer", "invocation-" + j.id)}
              >
                {j.client} · {j.request_id} · {clock(j.created)}
              </button>
            ))}
          </div>
        )}
        {data && !filters.focus && (
          <>
            <small>
              Latest {data.items.length} of {data.total} matching app traces ·{" "}
              {filters.hours ? "last " + filters.hours + " hours" : "all time"}{" "}
              · time measured at the root. Trace updates check every 2.4 seconds
              while visible.
            </small>
            {!!data.items.length && <Totals items={data.items} />}
          </>
        )}
      </section>
      {(!data || problem) && (
        <RequestState title="app traces" error={problem} retry={refresh} />
      )}
      {data &&
        (data.items.length || !query ? (
          <ExternalTraces
            records={data.items}
            guide={() => desk.jump("developer", "guide-Tracing")}
            desk={desk}
            onSelect={(id) => {
              pause(true);
              desk.remember("live-" + id);
            }}
          />
        ) : (
          <section className="wb-card wb-empty">
            <b>No matching app traces</b>
            <p>Try another filter or send a trace ping with a trace key.</p>
            <button onClick={() => desk.go("developer")}>
              Open Developer hub
            </button>
          </section>
        ))}
    </div>
  );
}
