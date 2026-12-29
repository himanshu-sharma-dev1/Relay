import type { Run } from "./types";

export type RunScope = Run["project"] | "";

export function asScope(value: string | null): RunScope {
  return value === "support" ||
    value === "invoice" ||
    value === "devops" ||
    value === "assistant"
    ? value
    : "";
}

export function scopedPath(path: string, task: RunScope, focus?: string) {
  const query = new URLSearchParams();
  if (task) query.set("task", task);
  if (focus) query.set("focus", focus);
  return query.size ? path + "?" + query : path;
}
