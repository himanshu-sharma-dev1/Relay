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
export type FieldChecks = Record<string, "match" | "missing" | "changed" | "extra" | "type">;
export type DataCheck = {
  id: number;
  application: number;
  client: number;
  request_id: string;
  trace: number | null;
  state: "match" | "hold" | "reported_match" | "reported_mismatch";
  fields: FieldChecks;
  observed: FieldChecks | null;
  created: string;
  reported: string | null;
};
export type Confirmation = {
  id: number;
  trace_id: string;
  stored: true;
  spans: number;
};
export type Delivery={
 id:number;kind:"support"|"devops"|"invoice";name:string;source_id:string;source_version:number;state:"review"|"approved"|"verified"|"held"|"unknown"|"expired"|"rejected"|"conflict"|"stale";
 run:number;request:number;request_id:string;expires:string|null;reviewer:string;updated:string
};
export type ClientReceipt={source_id:string; version:number;kind:string;request_id:string;run_id:number;decision:string; output:Record<string,string|number|null>}
export type Result = {
 delivery?:Delivery;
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
  simulated?:boolean;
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
    kind: "invoke" | "ingest" | "check";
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
    context?: Omit<Context, "invocation">&{record?:{id:string;version:number}},
  ): Promise<Result>;
  check(
    reference: Record<string, unknown>,
    output: Record<string, unknown>,
    requestId: string,
    options?: { observed?: Record<string, unknown>; trace?: number },
  ): Promise<DataCheck>;
  checkResult(requestId: string): Promise<DataCheck>;
  receipt(requestId: string): Promise<Result>;
  pull(requestId:string):Promise<Delivery&{receipt:ClientReceipt|null}>;
  verify(requestId:string):Promise<Delivery&{receipt:null}>;
  queue(requestId:string,input:{text:string;reference?:string;priority?:string}):Promise<{id:number;correlation:string;state:string;duplicate:boolean}>;
  submit(payload: Trace): Promise<Confirmation>;
  trace<T>(
    name: string,
    execute: (span: Span) => T | Promise<T>,
    traceId?: string,
    context?: Context,
  ): Promise<{ result: T; receipt: Confirmation | null; error?: string }>;
}
