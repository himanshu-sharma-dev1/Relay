import { labels, title, type Row, type Status } from "../api";

export type Handoff = Row & {
  at: string;
  latency: number | null;
  reader: string | null;
  issue: string | null;
  age: number;
  due: string | null;
  priority: string | null;
  phase: string | null;
};
export type Pulse = {
  items: Handoff[];
  total: number;
  counts: Record<Status, number>;
  time: string;
  recorded: number;
  checks: number;
  conflicts: number;
  open: number;
  overdue: number;
  critical: number;
};
export type Stage =
  "source" | "ledger" | "workflow" | "crm" | "verify" | "result";
export type Instrument = "map" | "heatmap" | "timing";
export const rate = (n: number, total: number) =>
  total ? Math.round((n / total) * 100) + "%" : "—";
export function duration(seconds: number) {
  const n = Math.abs(seconds);
  return (
    (n >= 3600 ? Math.floor(n / 3600) + "h " : "") +
    String(Math.floor((n % 3600) / 60)).padStart(2, "0") +
    ":" +
    String(n % 60).padStart(2, "0")
  );
}
export function describe(stage: Stage, row: Handoff) {
  const local = row.reader === "Fielddesk";
  const failed = ["error", "timeout", "no_trigger"].includes(row.attempt ?? "");
  const verified = row.status === "verified";
  const unknown = row.status === "unknown";
  const pending = row.status === "pending";
  const outcomeTone = verified
    ? "#5ce9ae"
    : pending
      ? "#83b7ff"
      : unknown
        ? "#bca7f8"
        : "#ff956e";
  const data = {
    source: {
      name: "Source",
      label: title(row.branch),
      tone: "#7dc9ff",
      summary: local
        ? "The original request fixes its ID, project and source content."
        : "The independent expectation fixes the enquiry ID and requested branch.",
    },
    ledger: {
      name: "Source ledger",
      label: row.issue === "missing_key" ? "Key missing" : "Recorded",
      tone: "#83bcff",
      summary:
        "The ledger preserves the original request across repeated deliveries.",
    },
    workflow: {
      name: local
        ? "AI checks"
        : row.reader === "n8n lab"
          ? "n8n"
          : "Automation",
      label: title(row.attempt || "No report"),
      tone: failed ? "#ffac6c" : "#b49aff",
      summary: local
        ? "A passing attempt means the model output passed the checks. A reviewed draft must still be returned to Fielddesk."
        : row.attempt
          ? "The last attempt reported " +
            title(row.attempt).toLowerCase() +
            ". This describes the workflow, independent of the destination result."
          : "No workflow event was supplied with this enquiry.",
    },
    crm: {
      name: "Destination",
      label: unknown ? "Uncertain" : row.reader || "Awaiting read",
      tone: unknown ? "#ffbd71" : "#57d9d1",
      summary: row.issue
        ? "The most recent check returned " +
          title(row.issue).toLowerCase() +
          "."
        : local
          ? "The reader compares the local draft with the source and the exact output of a checked run."
          : "Check the actual job ID, assigned branch and owner in destination evidence.",
    },
    verify: {
      name: "Relay",
      label: row.revision ? "Revision " + row.revision : "Awaiting check",
      tone: "#bcfb6a",
      summary: row.reason,
    },
    result: {
      name: verified ? "Confirmed" : pending ? "Waiting" : "Incident",
      label: labels[row.status],
      tone: outcomeTone,
      summary: verified
        ? "The most recent check confirmed a single assigned job at the correct branch."
        : pending
          ? "The handoff is waiting for fresh evidence or its deadline."
          : row.owner
            ? "This incident is assigned to " + row.owner + "."
            : "This incident is unassigned. Triage it from the incident board.",
    },
  };
  return data[stage];
}
export const cases = (rows: Handoff[], name: Status) =>
  rows.filter((i) => i.status === name);
