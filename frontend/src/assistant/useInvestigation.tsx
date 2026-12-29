import {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  type ReactNode,
} from "react";
import { api } from "../api";
import type { Desk } from "../useInbox";
import { openCase, mutable } from "../operations/shared";

export type Source = {
  kind: "case" | "branch" | "build";
  key: string;
  detail: string;
  id?: number;
  watch?: number;
  revision?: number;
};
export type Step = {
  tool: string;
  title: string;
  text: string;
  count: number;
  links: Source[];
  metrics: { label: string; value: string | number }[];
  ms: number;
};
export type Result = {
  id: number | null;
  intent: string;
  title: string;
  mode: "guided" | "hosted" | "fallback";
  runtime: string;
  created: string | null;
  guidance: string;
  ms: number;
  trace: Step[];
  question?: string;
  provider?: string;
  model?: string;
  planningMs?: number;
  tokens: number;
  fallback?: string;
};
type Catalog = {
  provider: string | null;
  model: string | null;
  available: boolean;
  builds: boolean;
  recipes: { key: string; name: string; tools: string[] }[];
  history: {
    id: number;
    mode: string;
    title: string;
    ms: number;
    created: string;
    tools: number;
    tokens: number;
  }[];
};
type Target = {
  kind: "case" | "build";
  id: number;
  key: string;
  watch?: number;
};
const prompts: Record<string, string> = {
  silent: "Which workflow successes actually failed?",
  overdue: "Who is overdue for acknowledgement?",
  incidents: "Which open incidents are urgent?",
  branches: "Which branch has the most issues?",
  unknown: "Where is the evidence uncertain?",
  safety: "Would it be safe to retry this case?",
  case: "Explain the selected case",
  build: "What step failed in this build?",
  builds: "Which builds failed?",
  runtimes: "Compare this run with a passing run",
  shift: "Summarize this shift",
};
export function prompt(key: string) {
  return prompts[key] || key;
}
function useSession(desk: Desk) {
  const [question, set] = useState(""),
    [mode, plan] = useState<"guided" | "hosted">("guided");
  const [result, show] = useState<Result>(),
    [asked, say] = useState(""),
    [error, fail] = useState("");
  const [catalog, library] = useState<Catalog>(),
    [revision, refresh] = useState(0);
  const [target, pin] = useState<Target>(),
    [active, busy] = useState(false);
  const [open, toggle] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const ctrl = useRef<AbortController | undefined>(undefined);
  const button = useRef<HTMLButtonElement>(null);
  const live = !!desk.box;
  const page = desk.view === "assistant";
  const enabled = live && (page || open);
  const write = !!mutable(desk);
  useEffect(() => {
    if (!live) {
      ctrl.current?.abort();
      ctrl.current = undefined;
      set("");
      show(undefined);
      say("");
      fail("");
      pin(undefined);
      library(undefined);
      toggle(false);
      plan("guided");
      busy(false);
    }
  }, [live]);
  useEffect(() => {
    if (!enabled) return;
    const request = new AbortController();
    api<Catalog>("assistant", undefined, request.signal)
      .then((c) => {
        if (!request.signal.aborted) {
          library(c);
          if (!c.available || !write) plan("guided");
        }
      })
      .catch((e) => {
        if (!request.signal.aborted) fail(e.message);
      });
    return () => request.abort();
  }, [enabled, revision, desk.version]);
  function capture() {
    if (desk.view === "inbox" && desk.row)
      return { id: desk.row.id, kind: "case" as const, key: desk.row.key };
    if (desk.view === "control" && desk.focusedCase.current)
      return { ...desk.focusedCase.current, kind: "case" as const };
    if (desk.view === "builds" && desk.focusedBuild.current)
      return { ...desk.focusedBuild.current, kind: "build" as const };
    return undefined;
  }
  function launch() {
    if (!desk.box) return;
    if (page) {
      document
        .querySelector<HTMLTextAreaElement>(".agents-page textarea")
        ?.focus();
      return;
    }
    const focus = capture();
    if (!ctrl.current) {
      if (focus?.kind !== target?.kind || focus?.id !== target?.id) {
        show(undefined);
        set("");
        say("");
      }
      pin(focus);
    }
    toggle(true);
  }
  function close() {
    modal.current?.close();
    toggle(false);
  }
  useEffect(() => {
    if (open && modal.current && !modal.current.open) modal.current.showModal();
  }, [open]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !document.querySelector("dialog[open]") &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "j"
      ) {
        e.preventDefault();
        launch();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function run({
    intent,
    text,
    id,
    focus = target,
  }: { intent?: string; text?: string; id?: number; focus?: Target } = {}) {
    const message = intent ? prompt(intent) : text?.trim() || question.trim();
    if ((!id && !message) || ctrl.current) return;
    const task = new AbortController();
    ctrl.current = task;
    busy(true);
    fail("");
    if (!id) {
      say(message);
      set("");
    } else say("Saved investigation");
    show(undefined);
    try {
      const body = {
        question: message,
        mode,
        ...(intent ? { intent } : {}),
        ...(focus?.kind === "case"
          ? { case: focus.id }
          : focus?.kind === "build"
            ? { build: focus.id, watch: focus.watch }
            : {}),
      };
      const answer = await api<Result>(
        id ? "assistant?run=" + id : "assistant",
        id ? undefined : body,
        task.signal,
      );
      if (task.signal.aborted) return;
      show(answer);
      if (!id) refresh((v) => v + 1);
      const link = answer.trace[0]?.links[0];
      if (["case", "safety", "build"].includes(answer.intent)) {
        pin(
          link?.id && link.kind !== "branch"
            ? { kind: link.kind, id: link.id, key: link.key, watch: link.watch }
            : undefined,
        );
      } else if (id) pin(undefined);
    } catch (e) {
      if (!task.signal.aborted) {
        fail(e instanceof Error ? e.message : "Investigation unavailable");
        if (!id) set(message);
      }
    } finally {
      if (ctrl.current === task) {
        ctrl.current = undefined;
        busy(false);
      }
    }
  }
  function reset() {
    show(undefined);
    say("");
    fail("");
    set("");
    pin(capture());
  }
  function navigate(link: Source) {
    close();
    if (link.kind === "case" && link.id) openCase(desk, link.key, link.id);
    if (link.kind === "branch") desk.go("inbox", { branch: link.key });
    if (link.kind === "build" && link.id && link.watch) {
      desk.focusedBuild.current = {
        id: link.id,
        key: link.key,
        watch: link.watch,
      };
      desk.go("builds");
      window.dispatchEvent(new Event("relay:build"));
    }
  }
  const choices =
    target?.kind === "build"
      ? ["build", "runtimes", "builds"]
      : target?.kind === "case"
        ? ["case", "safety", "silent"]
        : catalog?.builds
          ? ["builds", "runtimes", "shift"]
          : ["silent", "overdue", "branches"];
  return {
    refresh: () => refresh((v) => v + 1),
    question,
    set,
    mode,
    plan,
    result,
    asked,
    error,
    catalog,
    target,
    pin,
    active,
    run,
    navigate,
    choices,
    reset,
    modal,
    button,
    open,
    launch,
    close,
    write,
    scripted: !!desk.box?.examples,
    page,
  };
}
const Agent = createContext<ReturnType<typeof useSession> | null>(null);
export function AgentProvider({
  desk,
  children,
}: {
  desk: Desk;
  children: ReactNode;
}) {
  const session = useSession(desk);
  return <Agent.Provider value={session}>{children}</Agent.Provider>;
}
export function useInvestigation() {
  return useContext(Agent)!;
}
