import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { Desk } from "../useInbox";

export type Watch = {
  id: number;
  repo: string;
  managed: boolean;
  synced: string;
  error: string;
  available: number;
};
export type Attempt = {
  id: number;
  uid: number;
  number: number;
  attempt: number;
  workflow: string;
  sha: string;
  event: string;
  branch: string;
  state: string;
  conclusion: string;
  created: string;
  started: string | null;
  updated: string;
  duration: number | null;
  queue: number | null;
  inspected: string | null;
  review: string;
  version: number;
};
export type Step = {
  name: string;
  state: string;
  conclusion: string;
  started: string | null;
  ended: string | null;
  duration: number | null;
};
export type Job = Step & { id: number; steps: Step[]; total: number };
export type Detail = Attempt & {
  jobs: Job[];
  repo: string;
  total: number;
  reviewer: string;
  note: string;
};
export type Monitor = {
  watches: Watch[];
  watch: Watch | null;
  allowed: string[];
  managed: boolean;
  items: Attempt[];
};
export const failed = (row: Attempt | Step) =>
  ["failure", "timed_out", "startup_failure", "action_required"].includes(
    row.conclusion,
  );
export const tone = (row: Attempt | Step) =>
  "var(--" +
  (failed(row)
    ? "red"
    : row.conclusion === "success"
      ? "green"
      : !row.conclusion
        ? "amber"
        : "muted") +
  ")";
export const state = (row: Attempt | Step) =>
  (row.conclusion || row.state).replaceAll("_", " ");
export function duration(n?: number | null) {
  if (n == null) return "—";
  return (
    (n >= 3600 ? Math.floor(n / 3600) + "h " : "") +
    (n >= 60 ? Math.floor((n % 3600) / 60) + "m " : "") +
    (n % 60) +
    "s"
  );
}
export function percentile(items: Attempt[], p: number) {
  const times = items
    .flatMap((r) => (r.duration == null ? [] : [r.duration]))
    .sort((a, b) => a - b);
  return times.length ? times[Math.ceil(times.length * p) - 1] : null;
}
export function key(row: Attempt) {
  return "#" + row.number + (row.attempt > 1 ? "." + row.attempt : "");
}
export function runUrl(repo: string, r: Attempt) {
  return (
    "https://github.com/" +
    repo +
    "/actions/runs/" +
    r.uid +
    "/attempts/" +
    r.attempt
  );
}
export function useBuilds(desk: Desk) {
  const [data, set] = useState<Monitor>(),
    [busy, mark] = useState(""),
    [error, fail] = useState("");
  const [watch, choose] = useState<number | undefined>(
      desk.focusedBuild.current?.watch,
    ),
    [selected, select] = useState<number | undefined>(
      desk.focusedBuild.current?.id,
    ),
    [version, refresh] = useState(0);
  const [info, show] = useState<Detail>(),
    [auto, watching] = useState(false);
  const lock = useRef(false);
  const current =
    data?.items.find((i) => i.id === selected) ??
    data?.items.find((i) => failed(i) && i.inspected) ??
    data?.items[0];
  useEffect(() => {
    if (current && data?.watch)
      desk.focusedBuild.current = {
        id: current.id,
        watch: data.watch.id,
        key: key(current),
      };
    function focus() {
      const target = desk.focusedBuild.current;
      if (target) {
        select(target.id);
        choose(target.watch);
      }
    }
    window.addEventListener("relay:build", focus);
    return () => window.removeEventListener("relay:build", focus);
  }, [current?.id, data?.watch?.id]);
  const detail =
    info?.id === current?.id && info?.version === current?.version
      ? info
      : undefined;
  useEffect(() => {
    const controller = new AbortController();
    api<Monitor>(
      "builds" + (watch ? "?watch=" + watch : ""),
      undefined,
      controller.signal,
    )
      .then((m) => {
        if (!controller.signal.aborted) {
          set(m);
          fail("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message);
      });
    return () => controller.abort();
  }, [watch, version, desk.version]);
  useEffect(() => {
    if (!current) return;
    const controller = new AbortController();
    api<Detail>("builds?run=" + current.id, undefined, controller.signal)
      .then((m) => {
        if (!controller.signal.aborted) show(m);
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message);
      });
    return () => controller.abort();
  }, [current?.id, current?.version, current?.inspected, desk.version]);
  function swap(id: number) {
    set(undefined);
    choose(id);
    show(undefined);
    select(undefined);
    watching(false);
    refresh((v) => v + 1);
  }
  async function perform(op: string, args: object = {}) {
    if (lock.current) return;
    lock.current = true;
    mark(op);
    fail("");
    try {
      if (op === "sync" || op === "connect") {
        const response = await api<{ watch: number }>("builds", {
          op,
          watch: data?.watch?.id,
          ...args,
        });
        if (op === "connect") swap(response.watch);
        else refresh((v) => v + 1);
      } else if (current) {
        const response = await api<Detail>("builds", {
          op,
          run: current.id,
          version: current.version,
          ...args,
        });
        show(response);
        refresh((v) => v + 1);
      }
      return true;
    } catch (e) {
      fail(e instanceof Error ? e.message : "Unable to load workflow data.");
      watching(false);
    } finally {
      lock.current = false;
      mark("");
    }
  }
  useEffect(() => {
    if (!auto || !data?.watch) return;
    const timer = setInterval(() => {
      if (!document.hidden && !document.querySelector("dialog[open]"))
        void perform("sync");
    }, 120000);
    return () => clearInterval(timer);
  }, [auto, data?.watch?.id]);
  return {
    data,
    busy,
    error,
    fail,
    swap,
    select,
    current,
    detail,
    perform,
    auto,
    watching,
    refresh: () => refresh((v) => v + 1),
  };
}
export type Store = ReturnType<typeof useBuilds>;
