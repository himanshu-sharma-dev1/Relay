export type Kind =
  "step" | "chain" | "model" | "tool" | "check" | "http" | "retrieval";
export type ModelUsage = { model?: string; input?: number; output?: number };
export type Span = <T>(
  name: string,
  kind: Kind,
  task: (child: Span) => T | Promise<T>,
  usage?: ModelUsage,
) => Promise<T>;
export type Event = ModelUsage & {
  name: string;
  ms: number;
  start?: number;
  parent?: number | null;
  kind?: Kind;
  failed?: boolean;
};
export type Trace = {
  name: string;
  ms: number;
  trace_id: string;
  spans: Event[];
  failed?: boolean;
};
export type Confirmation = {
  id: number;
  trace_id: string;
  stored: true;
  spans: number;
};
export type Result = {
  request_id: string;
  run_id: number;
  model: string;
  passed: boolean;
  ms: number;
  output: Record<string, string | number | null>;
  checks: Record<string, boolean>;
  judge: { score: number; reason: string } | null;
  agent: { id: number; agent: number; name: string; version: number };
  trace: Array<{
    label: string;
    ms: number;
    error?: string;
    input?: number;
    output?: number;
    usd?: number | null;
    model?: string;
  }>;
};
export class RelayError extends Error {
  constructor(message: string, status?: number);
  status: number;
}
export class RelayClient {
  constructor(options?: {
    key?: string;
    port?: number | string;
    timeoutMs?: number;
  });
  status(): Promise<{
    id: number;
    name: string;
    kind: "invoke" | "ingest";
    enabled: boolean;
    agent: string | null;
    version: number | null;
    revision: number | null;
    task: string | null;
  }>;
  invoke(text: string, requestId: string): Promise<Result>;
  receipt(requestId: string): Promise<Result>;
  submit(payload: Trace): Promise<Confirmation>;
  trace<T>(
    name: string,
    execute: (span: Span) => T | Promise<T>,
    traceId?: string,
  ): Promise<{ result: T; receipt: Confirmation }>;
}
