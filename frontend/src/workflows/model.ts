import type { Budget } from "../observe/metrics";
import {
  Activity,
  ArrowRightLeft,
  BookOpen,
  Boxes,
  Braces,
  Cable,
  CircleCheck,
  Clock,
  Database,
  Files,
  GitBranch,
  Globe,
  Hand,
  Layers3,
  Mail,
  MousePointerClick,
  Network,
  Search,
  Send,
  Sparkles,
  Webhook,
  Workflow,
  Wrench,
} from "lucide-react";
export const catalog = {
  manual: ["Manual input", MousePointerClick],
  fielddesk: ["Fielddesk event", Mail],
  incident: ["Incident snapshot", Activity],
  webhook: ["Incoming webhook", Webhook],
  schedule: ["Scheduled input", Clock],
  map: ["Map field", Braces],
  condition: ["Condition", GitBranch],
  orders: ["Read parcel", Boxes],
  retrieve: ["Search knowledge", BookOpen],
  database: ["Workspace lookup", Database],
  http: ["Check services", Globe],
  mcp_orders: ["MCP parcel read", Cable],
  parallel: ["Parallel reads + join", Network],
  batch: ["Batch lookup", Files],
  agent: ["Saved agent", Wrench],
  gemini: ["Gemini task", Sparkles],
  pipeline: ["Agent pipeline", Workflow],
  evaluate: ["Evaluate result", Search],
  wait: ["Wait", Clock],
  review: ["Human approval", Hand],
  n8n: ["n8n handoff", Send],
  receipt: ["Verify CRM", ArrowRightLeft],
  finish: ["Finish", CircleCheck],
} as const;
export { Layers3 };
export type Kind = keyof typeof catalog;
export type Parameters = Record<string, string | number | boolean | string[]>;
export type Step = {
  key: string;
  kind: Kind;
  title: string;
  config: Parameters;
  next: string;
  otherwise: string;
};
export type Graph = {
  name: string;
  nodes: Step[];
  id?: number;
  workflow?: number;
  version?: number;
};
export type Definition = Required<Graph>;
export type Draft = { graph: Graph; selected: string; dirty: boolean };
export type Summary = {
  id: number;
  edition: number;
  revision: number;
  name: string;
  cursor: string;
  version: number;
  state: string;
  key: string;
  correlation: string;
  created: string;
  updated: string;
  trigger: number | null;
  incident: number | null;
  expires?: string;
  wake?: string;
};
export type Attempt = {
  id: number;
  node: string;
  kind: Kind;
  action: string;
  status: string;
  output: Record<string, unknown>;
  trace?: number;
  pipeline?: number;
  created: string;
  ms: number | null;
};
export type Run = Summary & {
  source: object;
  definition: Definition;
  proposal: {
    signature?: string;
    action?: string;
    target?: object;
    reviewer?: string;
  };
  steps: Attempt[];
};
export type Plan = {
  calls: number;
  reads: number;
  budget: Budget;
  targets: string[];
  reviews: string[];
  source: object;
  signature: string;
  enabled: boolean;
  steps: { key: string; reads: number; calls: number }[];
};
export type Library = {
  lab: boolean;
  definitions: Definition[];
  history: Summary[];
  reviews: number;
  agents: { id: number; name: string; version: number }[];
  pipelines: { id: number; name: string }[];
  fielddesk: { id: string; project: string }[];
  incidents: { id: number; external_id: string }[];
  outputs: Record<string, string[]>;
  triggers: {
    id: number;
    kind: string;
    due?: string;
    edition: number;
    edition__name: string;
    edition__version: number;
  }[];
};
export const initialInput = {
  text: "My parcel PKG-104 was damaged. What should I send?",
  reference: "PKG-104",
  priority: "normal",
};
export const triggers: Kind[] = [
  "manual",
  "fielddesk",
  "incident",
  "webhook",
  "schedule",
];
export const branches: Kind[] = ["condition", "evaluate", "review"];
export const modelKinds: Kind[] = ["agent", "gemini", "pipeline"];
export const types = Object.keys(catalog) as Kind[];
export const title = (step: Step) => step.title || catalog[step.kind][0];
export function params(kind: Kind, lib: Library): Parameters {
  const text = { path: "source.text" };
  const fields: Partial<Record<Kind, Parameters>> = {
    condition: { path: "source.priority", operator: "is", value: "high" },
    map: { ...text, prefix: "", suffix: "" },
    orders: { path: "source.reference" },
    mcp_orders: { path: "source.reference" },
    database: { table: "runs" },
    retrieve: { ...text },
    agent: { ...text, revision: lib.agents[0]?.id || 0 },
    gemini: { ...text, project: "support", judge: false },
    pipeline: { ...text, pipeline: lib.pipelines[0]?.id || 0 },
    evaluate: { from_step: "draft" },
    wait: { seconds: 60 },
    schedule: { minutes: 60 },
    review: { note: "Review the evidence before continuing." },
    n8n: { scenario: "success" },
    batch: { references: ["PKG-104", "PKG-205"] },
    parallel: { references: ["PKG-104", "PKG-205", "PKG-356"] },
    finish: { outcome: "done" },
  };
  return fields[kind] || {};
}
export const templates = [
  "Parcel triage",
  "Verify an n8n handoff",
  "Support copilot",
  "Invoice guard",
  "Orders in parallel",
  "Webhook inbox",
  "Scheduled check",
  "Incident review",
] as const;
export function template(
  name: (typeof templates)[number],
  lib: Library,
): Graph {
  function n(
    key: string,
    kind: Kind,
    next = "",
    config: Parameters = {},
    otherwise = "",
    title = "",
  ): Step {
    return {
      key,
      kind,
      next,
      otherwise,
      title,
      config: { ...params(kind, lib), ...config },
    };
  }
  const start = (next: string, kind: Kind = "manual") =>
    n("source", kind, next);
  const approve = (next: string, note: string) =>
    n("review", "review", next, { note }, "hold");
  const hold = n(
    "hold",
    "finish",
    "",
    { outcome: "held" },
    "",
    "Hold for review",
  );
  const done = n("done", "finish", "", {}, "", "Complete");
  switch (name) {
    case "Verify an n8n handoff":
      return {
        name,
        nodes: [
          start("review"),
          approve(
            "send",
            "Check the synthetic job and allow one attempt through the local n8n workflow.",
          ),
          n("send", "n8n", "verify"),
          n("verify", "receipt", "done"),
          hold,
          done,
        ],
      };
    case "Support copilot":
    case "Invoice guard": {
      const agent = lib.agents.find((v) => v.name === "Fielddesk copilot");
      const kind = name === "Support copilot" && agent ? "agent" : "gemini";
      return {
        name,
        nodes: [
          start("draft"),
          n(
            "draft",
            kind,
            "check",
            kind === "agent"
              ? { revision: agent!.id }
              : { project: name === "Invoice guard" ? "invoice" : "support" },
          ),
          n("check", "evaluate", "review", {}, "hold"),
          approve(
            "done",
            "Review this draft. Approval closes this run without sending the draft.",
          ),
          hold,
          done,
        ],
      };
    }
    case "Orders in parallel":
      return {
        name,
        nodes: [
          start("orders"),
          n("orders", "parallel", "count"),
          n("count", "map", "done", {
            path: "orders.count",
            prefix: "Found parcels · ",
          }),
          done,
        ],
      };
    case "Webhook inbox":
      return {
        name,
        nodes: [
          start("review", "webhook"),
          approve("done", "Check this incoming request."),
          hold,
          done,
        ],
      };
    case "Scheduled check":
      return {
        name,
        nodes: [start("runs", "schedule"), n("runs", "database", "done"), done],
      };
    case "Incident review":
      return {
        name,
        nodes: [
          start("label", "incident"),
          n("label", "map", "review", { prefix: "Reported issue · " }),
          approve(
            "done",
            "Review the saved incident revision. No incident fields will be changed.",
          ),
          hold,
          done,
        ],
      };
    default:
      return {
        name,
        nodes: [
          start("parcel"),
          n("parcel", "orders", "route"),
          n(
            "route",
            "condition",
            "review",
            { path: "parcel.state", operator: "is", value: "In transit" },
            "hold",
            "In transit?",
          ),
          approve("done", "Confirm that Dispatch should review this parcel."),
          hold,
          done,
        ],
      };
  }
}
