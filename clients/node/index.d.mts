export type Kind =
  "step" | "chain" | "model" | "tool" | "check" | "http" | "retrieval";
export type Context = {
  session_id?: string;
  correlation_id?: string;
  invocation?: number;
};
export type ModelUsage = {
  status?: number;
  attempt?: number;
  node?: string;
  cached?: number;
  reasoning?: number;
  first_token_ms?: number;
  model?: string;
  input?: number;
  output?: number;
};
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
export type Trace = Context & {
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
  invocation: number;
  session_id: string;
  correlation_id: string;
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
    application: number | null;
    name: string;
    kind: "invoke" | "ingest";
    enabled: boolean;
    agent: string | null;
    version: number | null;
    revision: number | null;
    task: string | null;
  }>;
  observe<T>(
    name: string,
    kind: Kind,
    task: (span: Span) => T | Promise<T>,
    attributes?: ModelUsage,
  ): Promise<T>;
  middleware(
    prefixes: string[],
  ): (
    request: { url?: string },
    response: {
      statusCode: number;
      writableFinished: boolean;
      once: (event: string, fn: () => void) => unknown;
    },
    next: () => void,
  ) => unknown;
  invoke(
    text: string,
    requestId: string,
    context?: Omit<Context, "invocation">,
  ): Promise<Result>;
  receipt(requestId: string): Promise<Result>;
  submit(payload: Trace): Promise<Confirmation>;
  trace<T>(
    name: string,
    execute: (span: Span) => T | Promise<T>,
    traceId?: string,
    context?: Context,
  ): Promise<{ result: T; receipt: Confirmation | null; error?: string }>;
}
