export const outcomes = [
  "verified",
  "mismatch",
  "missing",
  "duplicate",
  "pending",
  "unknown",
] as const;
export type Status = (typeof outcomes)[number];
export type Filter = Status | "all" | "review" | "mine";
export const screens = {
  inbox: "Enquiries",
  control: "Control room",
  projects: "AI projects",
  agents: "Agent studio",
  knowledge: "Knowledge base",
  datasets: "Datasets",
  experiments: "Experiments",
  developer: "Developer hub",
  fielddesk: "Fielddesk",
  pipelines: "Pipelines",
  home: "AI workspace",
  chat: "Agent chat",
  traces: "Trace explorer",
  assistant: "Agent lab",
  flows: "Flow builder",
  builds: "Build monitor",
  overview: "Overview",
  board: "Incidents",
  approvals: "Approvals",
  rules: "Routing rules",
  activity: "Activity log",
  insights: "Insights",
  connections: "Connections",
  plugins: "Plugins",
  studio: "Scenario studio",
  team: "Team access",
};
export type Screen = keyof typeof screens;
export type Criteria = {
  status: Filter;
  branch: string;
  period: string;
  q: string;
};
export const defaults: Criteria = {
  status: "all",
  branch: "",
  period: "all",
  q: "",
};
export type Row = {
  revision: number;
  id: number;
  key: string;
  scenario: string;
  branch: string;
  status: Status;
  reason: string;
  submitted: string;
  owner: string;
  attempt: string | null;
  checked: string | null;
  nextCheck: string | null;
};
export type Context = {
  training: boolean;
  personal: boolean;
  examples?: boolean;
  workspace: string;
  actor: string;
  role: string;
  connection: string;
  intelligence: string;
  importEnabled: boolean;
  labEnabled: boolean;
  snapshotAt: string | null;
  checkedAt: string;
};
export type Inbox = Context & {
  workspaceId: number | null;
  workspaces: { id: number; name: string; role: string }[];
  rows: Row[];
  folders: Record<"all" | "mine" | "review", number>;
  pinned: Row | null;
  total: number;
  counts: Record<Filter, number>;
  branches: string[];
  next: number | null;
  initialize?: boolean;
};
type RecordCount = { total: number; latest: string | null };
export type Workspace = Context & {
  evidence?: {
    provider: string;
    configured: boolean;
    keys: { invoke: number; ingest: number; check: number };
    builds: RecordCount;
    requests: RecordCount;
    traces: RecordCount;
    runs: RecordCount;
  };
  counts: Record<Status | "all" | "review", number>;
  enquiries: number;
  review: number;
  branches: (Record<Status, number> & { name: string; total: number })[];
  due: { size: number; oldest: string | null };
  deliveries: { size: number; last: string | null };
  source: string | null;
  intakeConfigured: boolean;
  conflicts: number;
  lastCheck: string | null;
  lastSuccess: string | null;
  lastIssue: string | null;
  readMs: number | null;
  checks: number;
  recoveries: number;
  reports: number;
  warnings: number;
  firstSubmission: string | null;
  lastSubmission: string | null;
};
export type Detail = {
  report: Report | null;
  id: number;
  revision: number;
  complete: boolean;
  fresh: boolean;
  canFix: boolean;
  lab: boolean;
  rule: number | null;
  adapter: string;
  issue: string;
  durationMs: number | null;
  received: string;
  captured: string | null;
  previousRead: string | null;
  attempts: { event_id: string; attempt: string; received_at: string }[];
  jobs: { job_id: string; owner: string | null; branch: string }[];
  history: { actor: string; action: string; created_at: string }[];
  observations: {
    revision: number;
    reason: string;
    status: string;
    captured_at: string;
    issue: string;
  }[];
  plan: null | {
    author: string;
    canReview: boolean;
    id: number;
    owner: string;
    expires: string;
    target: string;
  };
};
export type Report = {
  citations: string[];
  mode: string;
  question?: string;
  durationMs?: number;
  model?: string;
  tokens?: number;
  provider?: string;
  revision: number;
  facts: Record<string, string>;
  next: string;
  fallback?: string;
  references?: Record<string, string>;
};

export function csrf() {
  return (
    document.cookie
      .split("; ")
      .find((x) =>
        x.startsWith(
          location.port === "11655"
            ? "relay_rehearsal_csrf="
            : location.port === "1655"
              ? "relay_example_csrf="
              : "csrftoken=",
        ),
      )
      ?.split("=")[1] ?? ""
  );
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
const selectedWorkspace = new URLSearchParams(location.search).get("ws");
let workspaceHeader =
  selectedWorkspace === null
    ? ""
    : /^\d{1,19}$/.test(selectedWorkspace)
      ? selectedWorkspace
      : "0";
export function bindWorkspace(id: number | null) {
  workspaceHeader = id ? String(id) : "";
}
export async function request(
  path: string,
  body?: object,
  signal?: AbortSignal,
): Promise<Response> {
  const headers = new Headers();
  if (workspaceHeader) headers.set("X-Relay-Workspace", workspaceHeader);
  if (body) {
    headers.set("Content-Type", "application/json");
    headers.set("X-CSRFToken", csrf());
  }
  const res = await fetch("/api/v1/" + path, {
    cache: "no-store",
    headers,
    signal,
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  if (res.ok) return res;
  const data = await res.json().catch(() => ({}));
  throw new ApiError(
    data.detail ||
      (res.status === 403
        ? "Access expired or denied. Refresh the workspace or sign in again."
        : res.status === 413
          ? "These files are too large. Use a smaller export."
          : "Could not complete this request (" +
            res.status +
            "). Please refresh and try again."),
    res.status,
  );
}
export async function api<T>(
  path: string,
  body?: object,
  signal?: AbortSignal,
): Promise<T> {
  const res = await request(path, body, signal);
  return res.json().catch(() => ({}));
}
export const title = (s: string) =>
  s.replace(/[-_]/g, " ").replace(/^./, (v) => v.toUpperCase());
export const clock = (s: string) =>
  new Date(s).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
export function stamp(s?: string | null) {
  return s
    ? new Date(s).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "No record";
}
export const review = (r: Row) =>
  ["mismatch", "missing", "duplicate"].includes(r.status);
export const heading = (r: Row) =>
  r.scenario
    ? title(r.scenario)
    : r.status === "mismatch"
      ? r.reason.includes("branch")
        ? "Wrong branch"
        : "No owner"
      : title(r.branch) + " enquiry";
export const issues: Record<string, string> = {
  configuration: "No destination is configured.",
  credentials: "The provider needs a valid credential.",
  permissions: "The connector does not have read access.",
  rate_limited: "The provider has limited requests.",
  timeout: "The destination timed out.",
  unreachable: "The destination is unreachable.",
  provider: "The provider rejected the read.",
  invalid: "The provider returned unusable data.",
  incomplete: "The lookup did not cover all records.",
  stale: "The latest read is too old or has an invalid clock.",
  missing_key: "The correlation ID is missing.",
  unavailable: "The original request could not be read.",
  source_changed: "The source changed. Create a new request with its own ID.",
  receipt_conflict: "The draft on disk does not match a checked run.",
};
export const labels: Record<Filter, string> = {
  all: "All enquiries",
  review: "Needs review",
  mine: "Assigned to me",
  verified: "Verified",
  pending: "Pending",
  unknown: "Unknown",
  missing: "Missing",
  mismatch: "Mismatch",
  duplicate: "Duplicate",
};
export function download(filename: string, content: object) {
  const file = new Blob([JSON.stringify(content, null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
