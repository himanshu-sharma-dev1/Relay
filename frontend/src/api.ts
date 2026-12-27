export type Status =
  "pending" | "verified" | "unknown" | "duplicate" | "missing" | "mismatch";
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
};
export type Inbox = {
  rows: Row[];
  workspace: string;
  actor: string;
  role: string;
  total: number;
  initialize?: boolean;
};
export type Detail = {
  report: Report | null;
  id: number;
  revision: number;
  complete: boolean;
  fresh: boolean;
  canFix: boolean;
  attempts: { event_id: string; attempt: string; received_at: string }[];
  jobs: { job_id: string; owner: string | null; branch: string }[];
  history: { actor: string; action: string; created_at: string }[];
  observations: {
    revision: number;
    reason: string;
    status: string;
    captured_at: string;
  }[];
  plan: null | { id: number; owner: string; expires: string; target: string };
};
export type Report = {
  citations: string[];
  mode: string;
  revision: number;
  facts: Record<string, string>;
  next: string;
};
export async function api<T>(path: string, body?: object): Promise<T> {
  const token =
    document.cookie
      .split("; ")
      .find((x) => x.startsWith("csrftoken="))
      ?.split("=")[1] ?? "";
  const res = await fetch(
    "/api/v1/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRFToken": token },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(
      data.detail ||
        "Request failed (" + res.status + "). Refresh the page to retry.",
    );
  return data;
}
export const title = (s: string) =>
  s.replace(/[-_]/g, " ").replace(/^./, (v) => v.toUpperCase());
export const clock = (s: string) =>
  new Date(s).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
export const review = (r: Row) =>
  ["mismatch", "missing", "duplicate"].includes(r.status);
