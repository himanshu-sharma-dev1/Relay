import { labels, screens, type Screen, type Filter } from "../api";

export type WalkTargets = {
  thread?: number | null;
  revision?: number | null;
  citation?: string | null;
  request?: { id: string; run: number | null; enquiry: number | null } | null;
  pipeline?: number;
  experiment?: number;
};
export type Step = {
  screen: Screen;
  hint: string;
  target?: number | string;
  status?: Filter;
  enquiry?: number;
  q?: string;
  label?: string;
};
export type Walk = { index: number; title: string; steps: Step[] };
export const titleFor = (step: Step) =>
  step.label ?? (step.status ? labels[step.status] : screens[step.screen]);

// Navigation only. Do not call a model, probe a service or approve work here.
export function walks({
  thread,
  revision,
  citation,
  request,
  pipeline,
  experiment,
}: WalkTargets) {
  const inspect: Step[] = [
    {
      screen: "fielddesk",
      target: request?.id,
      hint: "Read the original ticket or invoice. Check whether its latest draft could be returned.",
    },
    {
      screen: "traces",
      target: request?.run ?? undefined,
      hint: "Inspect generation, deterministic checks and judge scores. A high score cannot override a failed check.",
    },
    {
      screen: "approvals",
      hint: "Compare held items with verified receipts. Open a decision to inspect the draft or pipeline step.",
    },
    {
      screen: "control",
      hint: "Follow each request from its submission through processing to the destination read.",
    },
    {
      screen: "inbox",
      status: "all",
      enquiry: request?.enquiry ?? undefined,
      q: request?.enquiry ? "FD-" + request.id : undefined,
      hint: "Select Source, AI checks or Fielddesk to compare the expected return with the file Relay read.",
    },
    {
      screen: "board",
      hint: "Inspect late or uncertain returns. Each open case has an owner, priority and deadline.",
    },
    {
      screen: "flows",
      hint: "Choose an enquiry and preview its path. Review proposed local changes before applying any.",
    },
    {
      screen: "activity",
      hint: "Follow the recorded checks, routing and operator decisions back to the original enquiry.",
    },
  ];
  const improve: Step[] = [
    {
      screen: "knowledge",
      target: citation ?? undefined,
      hint: "Search the source passages available to an agent and inspect their reference IDs.",
    },
    {
      screen: "agents",
      target: revision ? "revision-" + revision : undefined,
      hint: "Compare saved instructions and tools. Each version keeps its own configuration.",
    },
    {
      screen: "chat",
      target: thread ? "thread-" + thread : undefined,
      hint: "Inspect the assistant’s answer and citations. A question can become a labeled test case.",
    },
    {
      screen: "datasets",
      hint: "Read the expected verdict, field values and phrases before looking at the answers.",
    },
    {
      screen: "experiments",
      target: experiment,
      hint: "Compare matches, regressions, cost and latency. Review release limits or rescore saved answers offline.",
    },
    {
      screen: "traces",
      target: "cost",
      label: "Cost & usage",
      hint: "Compare model usage and pricing coverage. Unpriced calls remain visible.",
    },
    {
      screen: "pipelines",
      target: pipeline,
      hint: "Follow agent outputs through conditions, checks and any human decisions.",
    },
  ];
  const connect: Step[] = [
    {
      screen: "builds",
      hint: "Choose a GitHub Actions attempt to inspect its jobs and step outcomes.",
    },
    {
      screen: "projects",
      target: "devops",
      hint: "Follow the four stages of a project. Observe opens a saved run when one exists.",
    },
    {
      screen: "assistant",
      hint: "Open History to see how the investigation agent selected tools and collected evidence.",
    },
    {
      screen: "developer",
      target: "requests",
      label: "Client requests",
      hint: "Find a request ID and open its exact run. Receipt reads and duplicate submissions are counted separately.",
    },
    {
      screen: "developer",
      target: "spans",
      label: "App traces",
      hint: "Inspect external tool and model spans, including their parent calls and total duration.",
    },
    {
      screen: "plugins",
      hint: "Check a reader against a known request. A probe leaves the handoff state unchanged.",
    },
    {
      screen: "connections",
      hint: "Check the source, latest complete read and overdue work. Sync local files to reconcile recent changes.",
    },
    {
      screen: "team",
      hint: "Review who can access the workspace and which clients have permissions.",
    },
  ];
  const extra: Step[] = [
    {
      screen: "overview",
      hint: "Compare outcomes, unresolved cases and response deadlines across branches.",
    },
    {
      screen: "insights",
      hint: "Inspect branch totals, verification rates and transport warnings.",
    },
    {
      screen: "inbox",
      status: "mine",
      hint: "See active incidents assigned to your account. Open a case to review or release it.",
    },
    {
      screen: "inbox",
      status: "review",
      hint: "Investigate missing, mismatched or duplicate returns.",
    },
    {
      screen: "rules",
      hint: "Preview an ownership and priority rule against unrouted cases before publishing.",
    },
    {
      screen: "studio",
      hint: "Try edge cases against the same rules offline. Compare the expected and actual decisions.",
    },
  ];
  const complete = [
    {
      screen: "home",
      hint: "Start with three connected AI tasks, execution history and decisions.",
    } as Step,
    ...improve,
    ...connect,
    ...inspect,
    ...extra,
  ];
  return [
    {
      title: "Follow a handoff",
      subtitle: "From the source request to a checked return or incident",
      steps: inspect,
    },
    {
      title: "Improve an agent",
      subtitle: "From retrieved evidence to a measured release",
      steps: improve,
    },
    {
      title: "Connect an app",
      subtitle: "Builds, client requests, traces and permissions",
      steps: connect,
    },
    {
      title: "Explore every screen",
      subtitle: "Visit the full workspace, one tab at a time",
      steps: complete,
    },
  ];
}
