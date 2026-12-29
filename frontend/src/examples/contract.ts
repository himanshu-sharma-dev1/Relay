export const apps = {
  support: {
    name: "Fielddesk Support",
    short: "Support",
    port: 1661,
    type: "ticket",
    source: "Customer request",
    draft: "Reply draft",
    action: "Draft reply",
    store: "outbox",
    purpose:
      "Check the handbook and order, then approve a draft for your local outbox.",
  },
  devops: {
    name: "DevOps Copilot",
    short: "DevOps",
    port: 1662,
    type: "attempt",
    source: "Build evidence",
    draft: "Diagnosis",
    action: "Analyze build",
    store: "report archive",
    purpose:
      "Compare jobs and steps. Save an evidence-backed report without rerunning a build.",
  },
  invoice: {
    name: "Document Intelligence",
    short: "Invoices",
    port: 1663,
    type: "invoice",
    source: "Printed invoice",
    draft: "Extracted amounts",
    action: "Extract fields",
    store: "ledger",
    purpose:
      "Check the printed total against the extracted amounts before recording an invoice.",
  },
} as const;
export type Kind = keyof typeof apps;
export const kinds = Object.keys(apps) as Kind[];
export const states = {
  review: "Needs review",
  approved: "Ready to collect",
  verified: "Verified",
  held: "Held by checks",
  rejected: "Rejected",
  unknown: "Unknown",
  conflict: "Conflict",
  stale: "Source changed",
  expired: "Review expired",
};
export const help = {
  review: "Review this exact draft in Relay. After approval, collect it here.",
  approved:
    "Collect this draft in the app before the 30-minute approval expires.",
  verified:
    "Relay read the stored result and matched the source version, output and approval.",
  held: "Review the failed checks. Only a new, checked revision can be approved.",
  rejected: "The reviewer declined this version. The app cannot collect it.",
  unknown:
    "The destination could not be read. Check again before taking any action.",
  conflict:
    "A different or missing receipt needs investigation. Automatic collection is blocked.",
  stale:
    "A different source revision is active. Open the latest version in the app.",
  expired:
    "Approval ended before a result was confirmed. Check the source again.",
};
export type Status = keyof typeof states;
export type Delivery = {
  id: number;
  kind: Kind;
  name: string;
  source_id: string;
  source_version: number;
  state: Status;
  run: number;
  request: number;
  request_id: string;
  expires: string | null;
  reviewer: string;
  updated: string;
};
export type Output = Record<string, string | number | null>;
export type Judge = { score: number; reason: string } | null;
export type Report = {
  request_id: string;
  invocation: number;
  run_id: number;
  model: string;
  ms: number;
  passed: boolean;
  agent: { name: string; version: number };
  output: Output;
  judge: Judge;
  checks: Record<string, boolean>;
  delivery: Delivery;
  trace: {
    label: string;
    tool?: string;
    status?: string;
    ms: number;
    input?: number;
    output?: number;
  }[];
};
type Step = { name: string; result: string };
export type Build = {
  repo: string;
  number: number;
  uid: number;
  attempt: number;
  workflow: string;
  sha: string;
  branch: string;
  sample: boolean;
  result: string;
  jobs: (Step & { steps: Step[] })[];
};
export type Snapshot = {
  id: string;
  title: string;
  text: string;
  version: number;
  meta: Build;
  events: { event: string; at: string }[];
  result: Report | null;
  trace: { id: number } | null;
  routing?: {
    path: string[];
    intent: string;
    team: string;
    note: string;
    parcel?: string;
    status: "reported" | "disabled" | "unavailable";
    trace?: { id: number; spans: number } | null;
  };
  receipt: { run_id: number; output: Output; decision: string } | null;
};
export type Item = Snapshot & { past: Snapshot[] };
export type State = {
  kind: Kind;
  sdk: string;
  port: number;
  public_repo?: string;
  recorded: boolean;
  connected: boolean;
  items: Item[];
};
export function appUrl(kind: Kind, id?: string) {
  return (
    "http://localhost:" +
    (apps[kind].port +
      (["11655", "11661", "11662", "11663"].includes(window.location.port)
        ? 10000
        : 0)) +
    "/" +
    (id ? "?case=" + encodeURIComponent(id) : "")
  );
}
export function relay(port: number, view: string, focus?: number | string) {
  return (
    "http://127.0.0.1:" +
    port +
    "/?view=" +
    view +
    (focus ? "&focus=" + encodeURIComponent(focus) : "")
  );
}
export function stamp(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
export function status(item: Snapshot) {
  return item.result?.delivery.state;
}
export function describe(item: Snapshot) {
  const s = status(item);
  return s ? states[s] : "Unprocessed";
}
