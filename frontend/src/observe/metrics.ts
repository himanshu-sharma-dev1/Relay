import { total, type Run } from "../projects/types";
import { kinds } from "../workbench/shared";
export const ratings = {
  good: "Helpful",
  needs_work: "Needs work",
  flagged: "Flagged",
  unreviewed: "Unreviewed",
};
export type Rating = keyof typeof ratings;
export type Reviewed = Run & {
  review: { rating: Rating; note: string; updated: string } | null;
};
export type Budget = { used: number; limit: number; day: string };
export type Relations = {
  thread?: number;
  invocation?: number;
  delivery?: number;
  experiment?: number;
  dataset?: number;
  pipeline?: number;
  workflow?: number;
  request?: string;
  destination?: {
    channel: string;
    environment: string;
    name: string;
    state: string;
  };
};
export type Ledger = {
  links: Record<number, Relations>;
  focused?: Reviewed | null;
  runs: Reviewed[];
  budget: Budget;
  total: number;
  investigations: {
    id: number;
    title: string;
    created: string;
    mode: string;
    tools: number;
    ms: number;
    tokens: number;
  }[];
};
export const runName = (row: Run) =>
  row.agent ? row.agent.name + " · v" + row.agent.version : kinds[row.project];
export const duration = (n: number) =>
  n < 1000 ? Math.round(n) + " ms" : (n / 1000).toFixed(2) + " s";
export function summary(rows: Run[]) {
  const valid = rows.filter((r) => total(r, "usd") != null);
  const priced = valid.reduce((v, r) => v + (total(r, "usd") ?? 0), 0);
  const spans = rows.flatMap((r) =>
    r.trace.filter((s) => s.label === "Generate" || s.label === "Judge"),
  );
  const known = spans.filter((s) => s.input != null && s.output != null);
  const scores = rows.flatMap((r) => (r.judge ? [r.judge.score] : []));
  const sorted = rows.map((r) => r.ms).sort((a, b) => a - b);
  return {
    calls: spans.length,
    priced: valid.length,
    cost: priced,
    passed: rows.filter((r) => r.passed).length,
    attempts: known.length,
    incoming: known.reduce((v, s) => v + s.input!, 0),
    outgoing: known.reduce((v, s) => v + s.output!, 0),
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1] ?? null,
    average: scores.length
      ? scores.reduce((a, b) => a + b, 0) / scores.length
      : null,
    judged: scores.length,
  };
}
export function groups(rows: Run[], by: (r: Run) => string) {
  const merged = new Map<string, Run[]>();
  rows.forEach((r) => {
    const key = by(r);
    if (!merged.has(key)) merged.set(key, []);
    merged.get(key)!.push(r);
  });
  return [...merged]
    .map(([key, runs]) => ({ key, count: runs.length, ...summary(runs) }))
    .sort((a, b) => b.cost - a.cost || b.count - a.count);
}
