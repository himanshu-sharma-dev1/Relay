import type { Application, External, Invocation } from "../developer/data";
import { states, type Status } from "../examples/contract";

export type RequestItem = Pick<
  Invocation,
  | "id"
  | "created"
  | "agent"
  | "version"
  | "run"
  | "passed"
  | "ms"
  | "score"
  | "usage"
  | "reads"
  | "replays"
  | "read_at"
> & {
  destination: {
    id: number;
    version: number;
    state: Status;
    decided: string | null;
  } | null;
  checks_failed: number;
  observation: { state: Status; created: string } | null;
};
export type TraceItem = Pick<
  External,
  "id" | "invocation" | "created" | "name" | "ms" | "failed" | "incomplete"
> & {
  spans: number;
  tools: number;
  models: number;
  retries: number;
};
export type SessionData = {
  application: Pick<Application, "id" | "name" | "environment">;
  session_id: string;
  total: { requests: number; traces: number };
  requests: RequestItem[];
  traces: TraceItem[];
};

export function sessionMetrics({ requests, traces, total }: SessionData) {
  const known = requests.filter((r) => r.usage.usd != null);
  return {
    partial: requests.length < total.requests || traces.length < total.traces,
    verified: requests.filter((r) => r.destination?.state === "verified")
      .length,
    held: requests.filter((r) => r.passed === false).length,
    replays: requests.reduce((n, r) => n + r.replays, 0),
    tools: traces.reduce((n, t) => n + t.tools, 0),
    retries: traces.reduce((n, t) => n + t.retries, 0),
    calls: requests.reduce((n, r) => n + r.usage.calls, 0),
    metered: known.length,
    usd:
      known.length === requests.length && known.length
        ? known.reduce((n, r) => n + (r.usage.usd ?? 0), 0)
        : null,
  };
}

// Keep every string supplied by a caller, agent or reviewer out of this report.
// Local sequence numbers preserve the relation between requests and traces.
export function safeSession(data: SessionData, simulated: boolean) {
  const numbers = new Map(data.requests.map((r, i) => [r.id, i + 1]));
  return {
    format: "relay.session/1",
    simulated,
    total: data.total,
    metrics: sessionMetrics(data),
    requests: data.requests.map((r, i) => ({
      sequence: i + 1,
      revision: r.version,
      source_version: r.destination?.version ?? null,
      checks_failed: r.checks_failed,
      passed: r.passed,
      score: r.score,
      ms: r.ms,
      usage: r.usage,
      reads: r.reads,
      replays: r.replays,
      state: r.destination?.state ?? null,
      last_observation: r.observation?.state ?? null,
    })),
    traces: data.traces.map((t) => ({
      request: t.invocation ? (numbers.get(t.invocation) ?? null) : null,
      link: t.invocation
        ? numbers.has(t.invocation)
          ? "linked"
          : "outside window"
        : "independent",
      ms: t.ms,
      failed: t.failed,
      incomplete: t.incomplete,
      spans: t.spans,
      tools: t.tools,
      models: t.models,
      retries: t.retries,
    })),
  };
}

export function requestLabel(item: RequestItem) {
  return item.destination
    ? states[item.destination.state]
    : item.passed == null
      ? "Waiting for result"
      : item.passed
        ? "Checks passed"
        : "Held by checks";
}
export function traceLabel(item: TraceItem) {
  return item.failed
    ? "Failed trace"
    : item.incomplete
      ? "Partial trace"
      : "Reported trace";
}
export function records(data: SessionData) {
  const byId = new Set(data.requests.map((r) => r.id));
  const calls = data.requests.map((job) => ({
    key: "request-" + job.id,
    created: job.created,
    job: job as RequestItem | undefined,
    traces: data.traces.filter((t) => t.invocation === job.id),
    label: requestLabel(job),
  }));
  const independent = data.traces
    .filter((t) => !t.invocation || !byId.has(t.invocation))
    .map((trace) => ({
      key: "trace-" + trace.id,
      created: trace.created,
      job: undefined,
      traces: [trace],
      label: traceLabel(trace),
    }));
  return [...calls, ...independent].sort(
    (a, b) => Date.parse(a.created) - Date.parse(b.created),
  );
}
