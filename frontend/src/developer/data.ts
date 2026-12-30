export type Application = {
  id: number;
  name: string;
  environment: string;
  created: string;
  issued?: string;
  checked?: string;
  first_request?: string;
  first_trace?: string;
  first_read?: string;
  first_check?: string;
  last_check?: number;
};
export type LinkContext = {
  application: number | null;
  session_id: string;
  correlation_id: string;
};
export type Access = {
  target?: "" | import("../examples/contract").Kind;
  application: number | null;
  checked?: string;
  records: number;
  id: number;
  name: string;
  kind: "ingest" | "invoke" | "check";
  agent: string | null;
  version: number | null;
  revision: number | null;
  task: string | null;
  enabled: boolean;
  revoked: string | null;
  last: string | null;
  created: string;
};
export type External = LinkContext & {
  check?: Pick<import("./checks").DataCheck, "state" | "id">;
  invocation: number | null;
  run: number | null;
  reads: number;
  replays: number;
  agent?: string;
  version?: number;
  format?: "otlp";
  incomplete?: boolean;
  id: number;
  client: string;
  name: string;
  created: string;
  trace_id: string;
  ms: number;
  failed: boolean;
  spans: {
    name: string;
    kind: string;
    start: number;
    ms: number;
    parent: number | null;
    failed: boolean;
    model?: string;
    cached?: number;
    reasoning?: number;
    first_token_ms?: number;
    status?: number;
    attempt?: number;
    error?: string;
    node?: string;
    input?: number;
    output?: number;
    usd?: number;
  }[];
};
export type Invocation = LinkContext & {
  traces: number[];
  delivery: number | null;
  destination: {
    kind: import("../examples/contract").Kind;
    state: import("../examples/contract").Status;
    source: string;
    version: number;
    updated: string;
    decided: string | null;
    expires: string | null;
  } | null;
  score: number | null;
  failed_checks: string[];
  usage: {
    calls: number;
    priced: number;
    tokens: number | null;
    usd: number | null;
  };
  id: number;
  client: string;
  request_id: string;
  agent: string;
  version: number;
  run: number | null;
  model: string | null;
  ms: number | null;
  passed: boolean | null;
  created: string;
  read_at: string | null;
  reads: number;
  replays: number;
};
export type Connections = {
  readers: import("../examples/contract").Kind[];
  applications: Application[];
  clients: Access[];
  traces: External[];
  requests: Invocation[];
  request_count: number;
};
export const paths = [
  "status",
  "check",
  "invoke",
  "receipt",
  "traces",
  "pull",
  "verify",
] as const;
export type Op = (typeof paths)[number];
export const base = location.origin + "/api/v1/sdk/";
export const opBody = (op: Op) =>
  ({
    status: {},
    check: {
      request_id: "booking-" + crypto.randomUUID(),
      reference: { seat: "12A", fare_cents: 17900, cabin: "economy" },
      output: { seat: "4C", fare_cents: 17900, upgrade: "free" },
    },
    invoke: {
      request_id: "ask-" + crypto.randomUUID(),
      text: "My parcel arrived damaged. How do I report it?",
    },
    receipt: { request_id: "" },
    pull: { request_id: "" },
    verify: { request_id: "" },
    traces: {
      trace_id: crypto.randomUUID(),
      name: "Example event",
      ms: 15,
      spans: [{ name: "Example step", kind: "tool", ms: 12, start: 2 }],
    },
  })[op];
export async function call(op: Op, key: string, body: object) {
  const result = await fetch(base + op, {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    headers: {
      Authorization: "Bearer " + key.trim(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const value = await result.json();
  if (!result.ok)
    throw Error(value.detail || "Relay could not complete the request.");
  return value;
}
