export type Access = {
  records: number;
  id: number;
  name: string;
  kind: "ingest" | "invoke";
  agent: string | null;
  version: number | null;
  revision: number | null;
  task: string | null;
  enabled: boolean;
  revoked: string | null;
  last: string | null;
  created: string;
};
export type External = {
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
    input?: number;
    output?: number;
    usd?: number;
  }[];
};
export type Invocation = {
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
  clients: Access[];
  traces: External[];
  requests: Invocation[];
};
export const paths = ["status", "invoke", "receipt", "traces"] as const;
export type Op = (typeof paths)[number];
export const base = location.origin + "/api/v1/sdk/";
export const opBody = (op: Op) =>
  ({
    status: {},
    invoke: {
      request_id: "ask-" + crypto.randomUUID(),
      text: "My parcel arrived damaged. How do I report it?",
    },
    receipt: { request_id: "" },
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
