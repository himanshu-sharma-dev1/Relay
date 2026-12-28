import { labels, title, type Row, type Status, type Criteria } from "../api";

export type Flow = { attempt: string; status: Status; count: number };
export type Monitor = {
  time: string;
  period: string;
  branch: string;
  total: number;
  silent: number;
  warnings: number;
  flows: Flow[];
  reasons: { reason: string; status: Status; count: number }[];
  work: null | {
    open: number;
    overdue: number;
    acknowledged: number;
    unassigned: number;
    critical: number;
  };
  owners: { owner: string; count: number; overdue: number }[];
  next: (Row & { due: string; priority: string })[];
};
export type Drill = (criteria: Partial<Criteria>) => void;
export const colors: Record<Status, string> = {
  verified: "var(--green)",
  missing: "var(--red)",
  mismatch: "var(--amber)",
  pending: "var(--blue)",
  unknown: "var(--muted)",
  duplicate: "var(--purple)",
};
export const attempts: Record<string, string> = {
  unreported: "No report",
  no_trigger: "No trigger",
  success: "Success",
  error: "Error",
  timeout: "Timeout",
  submitted: "Submitted",
};
export function brief(data: Monitor, workspace: string, mode: string) {
  const lines = [
    "RELAY    /    SHIFT BRIEF",
    "",
    workspace + " · " + mode + " · " + data.time,
    (data.branch || "All branches") +
      " · " +
      (data.period === "all" ? "All time" : data.period) +
      " · " +
      data.total +
      " enquiries",
    "",
    data.silent +
      " reported successes with missing, duplicate or mismatched jobs.",
    data.warnings + " workflow errors or timeouts with verified jobs.",
    "",
    "LATEST ATTEMPT → DESTINATION RESULT",
    ...data.flows.map(
      (f) =>
        (attempts[f.attempt] ?? title(f.attempt)) +
        " → " +
        labels[f.status] +
        "    " +
        f.count,
    ),
    "",
    "OBSERVED EXCEPTIONS",
    ...data.reasons.map((r) => r.count + " × " + r.reason),
  ];
  if (data.work) {
    lines.push(
      "",
      "RESPONSE QUEUE",
      data.work.open +
        " open · " +
        data.work.overdue +
        " overdue · " +
        data.work.unassigned +
        " unassigned · " +
        data.work.critical +
        " critical",
      "",
      "NEXT RESPONSES (UTC)",
      ...data.next.map((i) =>
        [i.key, i.priority, i.owner || "Unassigned", i.due, i.reason].join(
          "   ",
        ),
      ),
    );
  }
  lines.push(
    "",
    "One latest decision per enquiry. Refresh evidence before taking action.",
  );
  const el = document.createElement("a");
  el.href = URL.createObjectURL(
    new Blob(
      [lines.map((s) => s.replace(/[\u0000-\u001f]/g, " ")).join("\n")],
      { type: "text/plain;charset=utf-8" },
    ),
  );
  el.download = "relay-brief-" + data.time.slice(0, 10) + ".txt";
  el.click();
  setTimeout(() => URL.revokeObjectURL(el.href), 1000);
}
