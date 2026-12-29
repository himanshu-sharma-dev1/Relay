import type { Draft } from "./flows/model";
import type { StudioDraft } from "./studio/model";
import { useEffect, useRef, useState } from "react";
import {
  api,
  ApiError,
  bindWorkspace,
  defaults,
  screens,
  labels,
  type Criteria,
  type Detail,
  type Filter,
  type Inbox,
  type Screen,
} from "./api";

import { asScope, type RunScope } from "./projects/scope";
import type { Walk } from "./home/walks";
const url = new URLSearchParams(location.search);
const initial = {
  status: (Object.keys(labels).find((k) => k === url.get("status")) ||
    "all") as Filter,
  branch: url.get("branch") || "",
  period: ["24h", "7d", "30d"].find((p) => p === url.get("period")) || "all",
  q: url.get("q") || "",
};
const firstScreen = (Object.keys(screens).find((k) => k === url.get("view")) ||
  (Array.from(url.keys()).some((k) => k !== "ws")
    ? "inbox"
    : "control")) as Screen;
type LoadMode = "replace" | "poll" | "append";
export function useInbox() {
  const [task, setTask] = useState(() => asScope(url.get("task")));
  const [walk, setWalk] = useState<Walk>();
  const focusedBuild = useRef<
    { id: number; watch: number; key: string } | undefined
  >(undefined);
  const focusedCase = useRef<{ id: number; key: string } | undefined>(
    undefined,
  );
  const automation = useRef<import("./workflows/model").Draft | undefined>(
    undefined,
  );
  const flowDraft = useRef<Draft | undefined>(undefined);
  useEffect(() => {
    function guard(e: BeforeUnloadEvent) {
      if (!flowDraft.current?.dirty && !automation.current?.dirty) return;
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);
  const studioDraft = useRef<StudioDraft | undefined>(undefined);
  const [box, setBox] = useState<Inbox>(),
    [detail, setDetail] = useState<Detail>(),
    [criteria, setCriteria] = useState<Criteria>(initial);
  const [entry, focus] = useState<string | undefined>(
    () => url.get("focus") || undefined,
  );
  // Navigating to a record loads it. Selecting an already loaded record only
  // updates its shareable URL, without restarting editors or triggering a second GET.
  const [selection, setSelection] = useState<string>();
  const navigation = useRef(0);
  const visit = navigation.current;
  const anchor = selection ?? entry;
  const [view, setView] = useState<Screen>(firstScreen),
    [selected, setSelected] = useState(() => {
      const key = Number(url.get("id"));
      return Number.isSafeInteger(key) && key > 0 ? key : 0;
    });
  const [mobile, setMobile] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const [pending, setPending] = useState(false),
    [version, setVersion] = useState(0);
  const controller = useRef<AbortController | undefined>(undefined),
    switching = useRef(false);
  const row =
    box?.rows.find((r) => r.id === selected) ||
    box?.rows.find((r) => r.scenario === "no-owner") ||
    box?.rows[0];
  const change = (patch: Partial<Criteria>) => {
    setCriteria((current) => ({ ...current, ...patch }));
    setMobile(false);
  };
  const open = (id: number) => {
    // An external case link can target a row outside the loaded page.
    // Never render a former selection under the new search term.
    if (!box?.rows.some((item) => item.id === id)) {
      controller.current?.abort();
      setBox(undefined);
      setDetail(undefined);
    }
    setSelected(id);
    setMobile(true);
  };
  const go = (page: Screen, filter?: Partial<Criteria>) => {
    navigation.current++;
    setView(page);
    setSelection(undefined);
    focus(undefined);
    setMobile(false);
    if (filter) {
      if (view !== "inbox") {
        controller.current?.abort();
        setBox(undefined);
        setDetail(undefined);
      }
      setCriteria({ ...defaults, ...filter });
      setSelected(0);
    }
  };
  function failure(e: unknown) {
    if (e instanceof DOMException && e.name === "AbortError") return;
    if (e instanceof ApiError && e.status === 403) {
      studioDraft.current = undefined;
      flowDraft.current = undefined;
      automation.current = undefined;
      focusedBuild.current = undefined;
      focusedCase.current = undefined;
      setBox(undefined);
      setDetail(undefined);
    }
    setError(e instanceof Error ? e.message : String(e));
  }
  async function load(mode: LoadMode = "replace", params = criteria) {
    if (mode === "poll" && (controller.current || switching.current)) return;
    controller.current?.abort();
    const task = new AbortController();
    controller.current = task;
    if (mode !== "poll") setLoading(true);
    try {
      const query = new URLSearchParams(params);
      if (mode === "append" && box?.next) query.set("before", String(box.next));
      if (mode !== "append" && selected) query.set("pin", String(selected));
      const get = () => api<Inbox>("outcomes?" + query, undefined, task.signal);
      let data = await get();
      if (data.initialize) {
        if (mode === "poll") {
          setPending(true);
          return;
        }
        await api("demo/runs", {}, task.signal);
        data = await get();
      }
      if (task.signal.aborted) return;
      // A deep link can target a case older than the first page. Keep it
      // in the current filter without moving the pagination cursor.
      if (data.pinned) data.rows.push(data.pinned);
      if (mode === "poll") {
        const loaded = new Map(box?.rows.map((r) => [r.id, r]));
        const changed =
          data.total !== box?.total ||
          data.rows.some((next) => {
            const old = loaded.get(next.id);
            return (
              old?.id !== next.id ||
              old?.revision !== next.revision ||
              old?.owner !== next.owner
            );
          });
        if (changed) setPending(true);
        return;
      }
      if (mode === "append" && box) {
        const unique = new Map(
          [...box.rows, ...data.rows].map((r) => [r.id, r]),
        );
        data.rows = [...unique.values()].sort((a, b) => b.id - a.id);
      }
      // Update the row and its evidence together. A split update unmounts the
      // active review and loses the timeline exactly when approval completes.
      const changed = data.rows.find(
        (item) => item.id === detail?.id && item.revision !== detail.revision,
      );
      if (changed && row?.id === changed.id) {
        const latest = await api<Detail>(
          "incidents/" + changed.id,
          undefined,
          task.signal,
        );
        if (task.signal.aborted) return;
        if (latest.revision !== changed.revision) {
          setPending(true);
          return;
        }
        setDetail(latest);
      }
      if (!box && data.personal && !url.size && view === "control")
        setView("home");
      bindWorkspace(data.workspaceId);
      setBox(data);
      setPending(false);
      setError("");
      setVersion((v) => v + 1);
    } catch (err) {
      if (!task.signal.aborted) failure(err);
    } finally {
      if (controller.current === task) {
        controller.current = undefined;
        setLoading(false);
      }
    }
  }
  async function switchData(reset = false) {
    switching.current = true;
    controller.current?.abort();
    setLoading(true);
    try {
      setBox(undefined);
      setDetail(undefined);
      studioDraft.current = undefined;
      flowDraft.current = undefined;
      automation.current = undefined;
      focusedBuild.current = undefined;
      focusedCase.current = undefined;
      if (reset) await api("demo/runs", {});
      setSelected(0);
      setMobile(false);
      setView("inbox");
      setCriteria({ ...defaults });
      setError("");
    } catch (e) {
      failure(e);
      setLoading(false);
    } finally {
      switching.current = false;
    }
  }
  useEffect(() => {
    const timer = setTimeout(() => load(), criteria.q ? 175 : 0);
    return () => clearTimeout(timer);
  }, [criteria]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden && box) load("poll");
    }, 20000);
    return () => clearInterval(timer);
  }, [criteria, box, selected]);
  useEffect(() => {
    if (!box) return;
    const p = new URLSearchParams();
    if (box.workspaceId) p.set("ws", String(box.workspaceId));
    if (row) {
      p.set("id", String(row.id));
      if (row.id !== selected) setSelected(row.id);
    }
    for (const key of Object.keys(defaults) as (keyof Criteria)[]) {
      if (criteria[key] !== defaults[key]) p.set(key, criteria[key]);
    }
    if (view !== "inbox") p.set("view", view);
    if (task && box.personal) p.set("task", task);
    if (anchor && box.personal && view !== "inbox") p.set("focus", anchor);
    history.replaceState({}, "", location.pathname + (p.size ? "?" + p : ""));
  }, [view, criteria, row, box, anchor, task]);
  useEffect(() => {
    const ctrl = new AbortController();
    if (row && view === "inbox")
      api<Detail>("incidents/" + row.id, undefined, ctrl.signal)
        .then((d) => {
          if (!ctrl.signal.aborted) {
            if (d.revision !== row.revision) setPending(true);
            else setDetail(d);
          }
        })
        .catch((e) => {
          if (!ctrl.signal.aborted) failure(e);
        });
    return () => ctrl.abort();
  }, [row?.id, row?.revision, view, version]);
  return {
    box,
    walk,
    task,
    selectTask: (value: RunScope) => {
      setTask(value);
      if (view === "traces") {
        setSelection(undefined);
        if (Number(entry)) focus(undefined);
      }
    },
    stopWalk: () => setWalk(undefined),
    follow: (next: Walk) => {
      setWalk(next);
      setTask("");
      const item = next.steps[next.index];
      go(
        item.screen,
        item.screen === "inbox"
          ? { status: item.status ?? "all", q: item.q ?? "" }
          : undefined,
      );
      if (item.screen === "inbox" && item.enquiry) open(item.enquiry);
      if (item.target) focus(String(item.target));
    },
    detail,
    row,
    criteria,
    view,
    mobile,
    loading,
    error,
    pending,
    version,
    change,
    open,
    go,
    entry,
    remember: (value?: string | number) => {
      if (navigation.current === visit) setSelection(String(value ?? ""));
    },
    jump: (screen: Screen, target: string | number, scope: RunScope = "") => {
      go(screen);
      if (screen === "traces" && Number(target)) setTask(scope);
      focus(String(target));
    },
    load,
    switchData,
    studioDraft,
    flowDraft,
    automation,
    focusedBuild,
    focusedCase,
    back: () => setMobile(false),
  };
}
export type Desk = ReturnType<typeof useInbox>;
