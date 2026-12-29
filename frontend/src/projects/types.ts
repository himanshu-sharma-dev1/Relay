import { FileScan, GitPullRequestArrow, MailOpen } from "lucide-react";
export const catalog = {
  devops: {
    label: "DevOps Copilot",
    icon: GitPullRequestArrow,
    hint: "Inspect a GitHub Actions run",
    color: "var(--blue)",
    about:
      "Read the first failing step from saved job metadata. Log contents and repository names stay local.",
  },
  support: {
    label: "Support desk",
    icon: MailOpen,
    hint: "Route a ticket and draft a reply",
    color: "var(--purple)",
    about:
      "Match a support policy by keywords, then draft a grounded reply. No email is sent.",
  },
  invoice: {
    label: "Document intelligence",
    icon: FileScan,
    hint: "Verify an invoice before handoff",
    color: "var(--green)",
    about:
      "Extract printed fields, check amounts and flag arithmetic errors. Use plain text with Invoice, Currency, Subtotal, Tax and Total on separate lines.",
  },
};
export type Id = keyof typeof catalog;
export type Step = {
  label: string;
  model?: string;
  ms: number;
  input?: number | null;
  output?: number | null;
  usd?: number | null;
  error?: string;
};
export type Run = {
  simulated?: boolean;
  id: number;
  source: string;
  project: Id | "assistant";
  agent?: { id: number; agent: number; version: number; name: string };
  references?: { ref: string; title: string; text: string }[];
  model: string;
  rubric?: string;
  prompt: string;
  group: string;
  created: string;
  ms: number;
  trace: Step[];
  output: Record<string, string | number | null>;
  checks: Record<string, boolean>;
  judge: { score: number; reason: string } | null;
  passed: boolean;
  policy?: { id: string; text: string };
  evidence?: object;
};
export type State = {
  history: Run[];
  items: { project: Id; id: string; label: string; reviewed?: boolean }[];
  prompts: Record<Id, string>;
  model: string;
  ready: boolean;
  models: string[];
};
export function total(run: Run, metric: "input" | "output" | "usd") {
  const calls = run.trace.filter(
    (s) => s.label === "Generate" || s.label === "Judge",
  );
  if (!calls.length || calls.some((s) => s[metric] == null)) return null;
  return calls.reduce((a, s) => a + (s[metric] ?? 0), 0);
}
export function price(run: Run) {
  const amount = total(run, "usd");
  return amount == null ? "—" : "$" + amount.toFixed(7);
}
export const outcome = (run: Run) =>
  run.passed
    ? "Checks passed"
    : run.trace.find((s) => s.label === "Generate" && s.error)
      ? "Failed"
      : "Blocked";
export function download(run: Run) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(run, null, 2)], { type: "application/json" }),
  );
  link.download = "relay-" + run.project + "-" + run.id + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
