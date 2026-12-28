import {
  Play,
  GitFork,
  DatabaseZap,
  Flag,
  StickyNote,
  Tag,
  AlarmClock,
  UserPlus,
  FileCheck2,
  ArrowUpRight,
  CheckCheck,
  ScanSearch,
  StepForward,
} from "lucide-react";
import { outcomes } from "../api";

export const catalog = {
  start: [
    "Start",
    Play,
    "#8dbeff",
    "Read the selected enquiry and its workflow attempt.",
  ],
  evidence: [
    "Check evidence",
    DatabaseZap,
    "#5fdec7",
    "Read the latest saved destination verdict and reason.",
  ],
  condition: [
    "Branch",
    GitFork,
    "#c5a3ff",
    "Follow Yes when the observed value matches.",
  ],
  guidance: [
    "Suggest a check",
    ScanSearch,
    "#7cc2ff",
    "Read a safe recommendation from the verification rules.",
  ],
  assign: [
    "Assign operator",
    UserPlus,
    "#ffd08a",
    "Route the open incident to an active workspace operator.",
  ],
  priority: [
    "Set priority",
    Flag,
    "#ffb572",
    "Set the incident priority without changing its deadline.",
  ],
  tag: ["Add tag", Tag, "#fa9ac1", "Label the incident for the board."],
  note: [
    "Add note",
    StickyNote,
    "#ffd681",
    "Append a note to the local audit history.",
  ],
  escalate: [
    "Escalate",
    ArrowUpRight,
    "#ff9385",
    "Move the incident to escalated and set critical priority.",
  ],
  acknowledge: [
    "Acknowledge",
    FileCheck2,
    "#79d5ea",
    "Record first response and move the incident to in progress.",
  ],
  snooze: [
    "Snooze",
    AlarmClock,
    "#d1b4ff",
    "Defer the incident. The response deadline is unchanged.",
  ],
  resume: [
    "Resume",
    StepForward,
    "#c0ec84",
    "Return an open incident to the queue.",
  ],
  finish: ["Finish", CheckCheck, "#c2f96a", "End this path."],
} as const;
export type Kind = keyof typeof catalog;
export const fields = {
  status: ["Outcome", outcomes],
  attempt: [
    "Workflow attempt",
    ["success", "error", "timeout", "submitted", "no_trigger", "unreported"],
  ],
  branch: ["Requested branch", []],
  priority: ["Priority", ["critical", "high", "normal", "low"]],
  incident: ["Incident state", ["open", "none"]],
  unassigned: ["Unassigned", ["yes", "no"]],
  overdue: ["Response overdue", ["yes", "no"]],
  silent: ["Silent failure", ["yes", "no"]],
} as const;
export type Field = keyof typeof fields;
export type Port = "next" | "yes" | "no";
export type Block = {
  id: string;
  kind: Kind;
  x: number;
  y: number;
  value?: string;
  field?: Field;
};
export type Wire = { source: string; target: string; port: Port };
export type Graph = { nodes: Block[]; edges: Wire[] };
export type Draft = {
  name: string;
  graph: Graph;
  id?: number;
  version?: number;
  dirty?: boolean;
};
export type Selection = {
  id: number;
  name: string;
  version: number;
  updated_at: string;
};
export type CaseRef = {
  id: number;
  key: string;
  branch: string;
  status: string;
  scenario: string;
};
export type Step = {
  id: string;
  kind: Kind;
  port: Port | null;
  detail: string;
  value: string;
};
export type Trace = {
  steps: Step[];
  effects: number;
  blocked?: boolean;
  revision: number;
  ticket?: string | null;
  expiresIn?: number;
  id?: number;
  case?: number;
  created?: string;
  actor?: string;
};
export type Run = {
  id: number;
  name: string;
  case: number;
  key: string;
  actor: string;
  effects: number;
  revision: number;
  created: string;
};
export type Report = {
  limit: number;
  asOf: string;
  truncated: boolean;
  baseline: string | null;
  visits: Record<string, number>;
  branches: Record<string, number>;
  paths: number;
  cases: {
    id: number;
    key: string;
    status: string;
    path: string[];
    effects: number;
    blocked: boolean;
    previous?: number;
    wasBlocked?: boolean;
    changed?: boolean;
  }[];
};
export type Library = {
  cases: CaseRef[];
  operators: string[];
  flows: Selection[];
  runs: Run[];
};
export const keys = Object.keys(catalog) as Kind[];
export const ports = (kind: Kind): Port[] =>
  kind === "condition" ? ["yes", "no"] : kind === "finish" ? [] : ["next"];
export const fresh = (kind: Kind, id: string, x: number, y: number): Block => {
  const common = { id, kind, x, y };
  if (kind === "condition")
    return { ...common, field: "status", value: "mismatch" };
  const value = (
    {
      assign: "@me",
      tag: "triage",
      priority: "high",
      note: "Investigate delivery evidence.",
      snooze: "60",
    } as Partial<Record<Kind, string>>
  )[kind];
  return value ? { ...common, value } : common;
};
export function caption(node: Block) {
  if (node.field) return fields[node.field][0] + " = " + (node.value || "…");
  if (node.kind === "snooze") return node.value + " minutes";
  if (node.kind === "assign" && node.value === "@me") return "Run owner";
  return (
    node.value ||
    (
      {
        start: "Selected enquiry",
        finish: "Stop here",
        evidence: "Latest observation",
        guidance: "Suggested next step",
        escalate: "Critical priority",
        acknowledge: "Record first response",
        resume: "Open queue",
      } as Partial<Record<Kind, string>>
    )[node.kind] ||
    ""
  );
}
export function arrange(g: Graph): Graph {
  const depth = new Map(g.nodes.map((n) => [n.id, 0]));
  for (let n = 0; n < g.nodes.length; n++) {
    let moved = false;
    for (const e of g.edges) {
      if ((depth.get(e.target) ?? 0) <= (depth.get(e.source) ?? 0)) {
        depth.set(e.target, (depth.get(e.source) ?? 0) + 1);
        moved = true;
      }
    }
    if (!moved) break;
    if (n === g.nodes.length - 1) return g;
  }
  // Keep a branch in its lane until a second path joins it.
  const lanes = new Map<string, number>();
  const positioned = [...g.nodes].sort(
    (a, b) => depth.get(a.id)! - depth.get(b.id)!,
  );
  const placed = new Map<number, number[]>();
  for (const node of positioned) {
    const h = depth.get(node.id)!;
    const parents = g.edges.filter((e) => e.target === node.id);
    const offsets = parents.map(
      (e) =>
        (lanes.get(e.source) ?? 0) +
        (e.port === "yes" ? -1 : e.port === "no" ? 1 : 0),
    );
    const center = offsets.length
      ? offsets.reduce((a, b) => a + b, 0) / offsets.length
      : 0;
    let x = center;
    const occupied = placed.get(h) || [];
    for (
      let attempt = 1;
      occupied.some((prev) => Math.abs(prev - x) < 1.9);
      attempt++
    )
      x = center + (attempt % 2 ? 1 : -1) * Math.ceil(attempt / 2) * 2;
    lanes.set(node.id, x);
    placed.set(h, [...occupied, x]);
  }
  return {
    ...g,
    nodes: g.nodes.map((node) => {
      const h = depth.get(node.id)!;

      return {
        ...node,
        x: Math.round(360 + lanes.get(node.id)! * 152),
        y: 120 + h * 156,
      };
    }),
  };
}
export function insert(
  g: Graph,
  kind: Kind,
  after?: string,
  port: Port = "next",
) {
  const id = "step-" + crypto.randomUUID().slice(0, 7);
  const parent = g.nodes.find((n) => n.id === after);
  const old = g.edges.find((e) => e.source === after && e.port === port);
  const added = fresh(
    kind,
    id,
    (parent?.x ?? 270) + 32,
    (parent?.y ?? 0) + 155,
  );
  const links = g.edges.filter((e) => e !== old);
  if (after && parent && ports(parent.kind).includes(port))
    links.push({ source: after, port, target: id });
  if (old && kind !== "finish")
    links.push({
      source: id,
      port: kind === "condition" ? "yes" : "next",
      target: old.target,
    });
  return { graph: arrange({ nodes: [...g.nodes, added], edges: links }), id };
}
export function remove(g: Graph, id: string) {
  const to = g.edges.filter((e) => e.source === id);
  const edges = g.edges
    .filter((e) => e.source !== id)
    .flatMap((e) =>
      e.target !== id
        ? [e]
        : to.length === 1 && to[0].target !== e.source
          ? [{ ...e, target: to[0].target }]
          : [],
    );
  return arrange({ nodes: g.nodes.filter((n) => n.id !== id), edges });
}
export function link(g: Graph, source: string, port: Port, target: string) {
  const edges = g.edges.filter((e) => e.source !== source || e.port !== port);
  if (target) edges.push({ source, target, port });
  return { ...g, edges };
}
export function template(
  name: string,
  field: Field,
  value: string,
  yes: Kind,
  yesValue?: string,
): Draft {
  const action = fresh(yes, "action", 0, 0);
  if (yesValue) action.value = yesValue;
  const nodes: Block[] = [
    fresh("start", "begin", 0, 0),
    { ...fresh("condition", "gate", 0, 0), field, value },
    action,
    fresh("guidance", "advice", 0, 0),
    fresh("finish", "end", 0, 0),
  ];
  const edges: Wire[] = [
    { source: "begin", port: "next", target: "gate" },
    { source: "gate", port: "yes", target: "action" },
    { source: "gate", port: "no", target: "advice" },
    { source: "action", port: "next", target: "end" },
    { source: "advice", port: "next", target: "end" },
  ];
  return { name, graph: arrange({ nodes, edges }) };
}
export const returnsFlow = template(
  "Review overdue returns",
  "status",
  "missing",
  "tag",
  "needs-review",
);
export const templates = [
  template("Escalate silent failures", "silent", "yes", "escalate"),
  template("Claim unassigned incidents", "unassigned", "yes", "assign"),
  template(
    "Tag duplicate jobs",
    "status",
    "duplicate",
    "tag",
    "duplicate-check",
  ),
  template("Flag uncertain reads", "status", "unknown", "priority", "high"),
  template("Prioritize overdue work", "overdue", "yes", "priority", "critical"),
  returnsFlow,
  {
    name: "New flow",
    graph: arrange({
      nodes: [fresh("start", "begin", 0, 0), fresh("finish", "end", 0, 0)],
      edges: [{ source: "begin", port: "next", target: "end" }],
    }),
  },
];
