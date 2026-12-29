import type { Invocation } from "./data";
import { states } from "../examples/contract";

export const groups = {
  held: { label: "Held", tone: "red" },
  review: { label: "Review", tone: "amber" },
  approved: { label: "Collect", tone: "purple" },
  verified: { label: "Verified", tone: "green" },
  investigate: { label: "Investigate", tone: "red" },
  rejected: { label: "Rejected", tone: "muted" },
  untracked: { label: "SDK only", tone: "blue" },
  pending: { label: "In progress", tone: "muted" },
} as const;
export type Group = keyof typeof groups;
export const groupKeys = Object.keys(groups) as Group[];
export type Scope = {
  application: string;
  days: string;
  group: "" | Group;
  selected?: number;
};
export function readScope(entry?: string): Scope {
  const match = entry?.match(
    /^outcomes-(all|unassigned|\d{1,18})-(any|1|7|30)-([a-z]+)(?:-(\d{1,16}))?$/,
  );
  if (!match) return { application: "", days: "", group: "" };
  return {
    application: match[1] === "all" ? "" : match[1],
    days: match[2] === "any" ? "" : match[2],
    group: groupKeys.find((k) => k === match[3]) ?? "",
    selected: Number(match[4]) || undefined,
  };
}
export function focus(scope: Scope) {
  return [
    "outcomes",
    scope.application || "all",
    scope.days || "any",
    scope.group || "all",
    scope.selected,
  ]
    .filter(Boolean)
    .join("-");
}
export function requestUrl(scope: Scope) {
  const params = new URLSearchParams();
  if (scope.application) params.set("application", scope.application);
  if (scope.days) params.set("days", scope.days);
  return params.size ? "developer?" + params.toString() : "developer";
}
export function groupOf(row: Invocation): Group {
  if (!row.run) return "pending";
  const state = row.destination?.state;
  if (!state) return row.passed ? "untracked" : "held";
  switch (state) {
    case "unknown":
    case "stale":
    case "expired":
    case "conflict":
      return "investigate";
    default:
      return state;
  }
}
export function label(row: Invocation) {
  if (row.destination) return states[row.destination.state];
  return row.run
    ? row.passed
      ? "No return tracking"
      : "Checks failed"
    : "Awaiting result";
}
export function disagreement(row: Invocation) {
  return row.passed === false && (row.score ?? 0) >= 4;
}
export function matches(row: Invocation, query: string, filter: string) {
  const known = [
    row.client,
    row.agent,
    row.model,
    row.request_id,
    row.session_id,
    row.correlation_id,
    row.run && "#" + row.run,
    row.destination?.source,
    row.destination?.state,
    ...row.failed_checks,
  ]
    .join(" ")
    .toLowerCase();
  return (
    known.includes(query.trim().toLowerCase()) &&
    (!filter ||
      (filter === "read" && row.reads > 0) ||
      (filter === "unread" && row.run && !row.reads) ||
      (filter === "replay" && row.replays > 0) ||
      (filter === "held" && !row.passed) ||
      (filter === "score" && disagreement(row)) ||
      (filter === "unpriced" && row.run && row.usage.usd == null) ||
      (filter === "no-trace" && !row.traces.length))
  );
}
export function aggregate(rows: Invocation[]) {
  const timed = rows
    .flatMap((row) => (row.ms == null ? [] : [row.ms]))
    .sort((a, b) => a - b);
  const priced = rows.flatMap((row) =>
    row.usage.usd == null ? [] : [row.usage.usd],
  );
  const misses = new Map<string, number>();
  for (const row of rows)
    for (const name of row.failed_checks)
      misses.set(name, (misses.get(name) ?? 0) + 1);
  return {
    requests: rows.length,
    calls: rows.reduce((sum, row) => sum + row.usage.calls, 0),
    traced: rows.filter((row) => row.traces.length).length,
    disagreements: rows.filter(disagreement).length,
    p95: timed[Math.ceil(timed.length * 0.95) - 1] ?? null,
    priced: priced.length,
    estimated_usd: priced.length
      ? Number(priced.reduce((a, b) => a + b, 0).toFixed(9))
      : null,
    rules: [...misses.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    ),
    counts: groupKeys
      .map((key) => ({
        key,
        count: rows.filter((row) => groupOf(row) === key).length,
      }))
      .filter((item) => item.count),
  };
}
export function diagnostic(rows: Invocation[], practice: boolean) {
  return {
    format: "relay.outcomes/1",
    created: new Date().toISOString(),
    simulated: practice,
    metrics: aggregate(rows),
    records: rows.map((row) => ({
      id: row.id,
      application: row.application,
      run: row.run,
      traces: row.traces,
      created: row.created,
      state: row.destination?.state ?? groupOf(row),
      delivery: row.delivery,
      passed: row.passed,
      score: row.score,
      failed_checks: row.failed_checks,
      ms: row.ms,
      usage: row.usage,
      reads: row.reads,
      replays: row.replays,
    })),
  };
}
