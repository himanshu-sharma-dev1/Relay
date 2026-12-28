import { useState, useEffect, useRef } from "react";
import type { Desk } from "../useInbox";
import { api } from "../api";
import { mutable } from "../operations/shared";
import {
  arrange,
  returnsFlow,
  templates,
  ports,
  remove,
  link,
  insert,
  type Port,
  type Graph,
  type Kind,
  type Wire,
  type Block,
  type Library,
  type Draft,
  type Selection,
  type Run,
  type Trace,
  type Report,
} from "./model";
import { readFile, type External } from "./exchange";

export type Tab = "test" | "edit" | "history" | "library";
export default function useEditor(desk: Desk) {
  const local = desk.box?.personal && desk.box.connection === "Fielddesk";
  const [draft, set] = useState(
    desk.flowDraft.current || (local ? returnsFlow : templates[0]),
  );
  const [selected, select] = useState<string>();
  const [sample, pick] = useState<number>();
  const [before, past] = useState<Draft[]>([]),
    [after, future] = useState<Draft[]>([]);
  const [external, inspect] = useState<External>();
  const [tab, switchTo] = useState<Tab>("test");
  const [trace, show] = useState<Trace>(),
    [step, highlight] = useState<number>();
  const [data, library] = useState<Library>(),
    [busy, mark] = useState(""),
    [error, fail] = useState(""),
    [notice, say] = useState("");
  const [query, search] = useState(""),
    [refresh, reload] = useState(0);
  const [canvasVersion, fit] = useState(0);
  const [full, expand] = useState(false);
  const [report, publish] = useState<Report>();
  const [baseline, compare] = useState("");
  const [adding, palette] = useState(false);
  const confirm = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const write = !!mutable(desk);
  const graph = external?.graph || draft.graph;
  const node = graph.nodes.find((n) => n.id === selected);
  const current =
    data?.cases.find((c) => c.id === sample) ??
    (sample === undefined
      ? (data?.cases.find((c) => c.scenario === "no-owner") ?? data?.cases[0])
      : undefined);
  const redraw = () => fit((i) => i + 1);
  useEffect(() => {
    desk.flowDraft.current = draft;
  }, [draft]);
  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(
      () => {
        api<Library>(
          "flows" + (query ? "?q=" + encodeURIComponent(query) : ""),
          undefined,
          ctrl.signal,
        )
          .then((d) => {
            if (!ctrl.signal.aborted) {
              library(d);
              if (!query && sample === undefined)
                pick(
                  (prev) =>
                    prev ??
                    (
                      d.cases.find((c) =>
                        local
                          ? c.status === "missing"
                          : c.scenario === "no-owner",
                      ) || d.cases[0]
                    )?.id,
                );
            }
          })
          .catch((e) => {
            if (!ctrl.signal.aborted) fail(e.message);
          });
      },
      query ? 200 : 0,
    );
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [desk.version, query, refresh]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        if (adding) palette(false);
        else expand(false);
      }
      if (
        e.target instanceof Element &&
        e.target.closest("input,select,textarea,[contenteditable]")
      )
        return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo(e.shiftKey);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  function invalidate() {
    fail("");
    say("");
    show(undefined);
    publish(undefined);
    highlight(undefined);
  }
  function changeCase(id?: number) {
    invalidate();
    pick(id);
  }
  function loadDraft(value: Draft) {
    if (draft.dirty && !window.confirm("Replace the unsaved flow in this tab?"))
      return false;
    invalidate();
    set(value);
    palette(false);
    compare("");
    past([]);
    future([]);
    select(undefined);
    switchTo("test");
    inspect(undefined);
    redraw();
    return true;
  }
  function change(patch: Partial<Draft>, layout = false) {
    if (lock.current || external) return;
    invalidate();
    past((prev) => [...prev.slice(-49), draft]);
    future([]);
    set({ ...draft, ...patch, dirty: true });
    if (layout) redraw();
  }
  function undo(redo = false) {
    if (lock.current || external) return;
    const history = redo ? after : before;
    const last = history.at(-1);
    if (!last) return;
    invalidate();
    if (redo) {
      future(after.slice(0, -1));
      past([...before, draft]);
    } else {
      past(before.slice(0, -1));
      future([...after, draft]);
    }
    set(last);
    select(undefined);
    switchTo("test");
    redraw();
  }
  function choose(id?: string) {
    select(id);
    switchTo(id ? "edit" : "test");
    palette(false);
  }
  function mutate(id: string, patch: Partial<Block>) {
    change({
      graph: {
        ...graph,
        nodes: graph.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
      },
    });
  }
  function connect(e: Wire) {
    const dest = graph.nodes.find((n) => n.id === e.target);
    if (e.target === e.source || dest?.kind === "start") {
      fail("Choose a different target. Start has no inputs.");
      return;
    }
    change({ graph: link(graph, e.source, e.port, e.target) });
  }
  function add(kind: Kind, port?: Port) {
    if (graph.nodes.length >= 32) {
      fail("A flow can contain up to 32 nodes.");
      return;
    }
    if (node?.kind === "finish") {
      if (kind === "finish") return;
      const parent = graph.edges.find((e) => e.target === node.id);
      if (parent) {
        const { id, graph: next } = insert(
          graph,
          kind,
          parent.source,
          parent.port,
        );
        change({ graph: next }, true);
        choose(id);
        return;
      }
    }
    const parent = node ?? graph.nodes.find((n) => n.kind === "start");
    const { graph: next, id } = insert(
      graph,
      kind,
      parent?.id,
      port ?? (parent ? ports(parent.kind)[0] : "next"),
    );
    change({ graph: next }, true);
    choose(id);
  }
  function drop() {
    if (!node || node.kind === "start") return;
    change({ graph: remove(graph, node.id) }, true);
    choose(undefined);
  }
  function duplicate() {
    if (!node || node.kind === "start" || graph.nodes.length >= 32) return;
    const key = "copy-" + crypto.randomUUID().slice(0, 7);
    const copy = { ...node, x: node.x + 258, y: node.y, id: key };
    change({ graph: { ...graph, nodes: [...graph.nodes, copy] } }, true);
    choose(key);
  }
  async function task<T>(name: string, fn: () => Promise<T>) {
    if (lock.current) return;
    lock.current = true;
    mark(name);
    say("");
    fail("");
    try {
      return await fn();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Could not complete this action.");
    } finally {
      lock.current = false;
      mark("");
    }
  }
  const definition = { name: draft.name.trim(), graph: draft.graph };
  function save(copy = false) {
    return task("save", async () => {
      const item = await api<Selection>("flows", {
        op: "save",
        ...definition,
        ...(copy ? {} : { id: draft.id, version: draft.version }),
      });
      set({ ...definition, id: item.id, version: item.version, dirty: false });
      past([]);
      future([]);
      reload((i) => i + 1);
      say("Saved version " + item.version + ".");
    });
  }
  function open(id: number, version?: number) {
    return task("open", async () => {
      const flow = await api<Draft & { head: number }>(
        "flows?id=" + id + (version ? "&version=" + version : ""),
      );
      if (
        loadDraft({
          graph: flow.graph,
          name: flow.name,
          id: flow.id,
          version: flow.head,
          dirty: flow.head !== flow.version,
        }) &&
        flow.head !== flow.version
      )
        say(
          "Loaded version " +
            flow.version +
            ". Save to publish it as a new version.",
        );
    });
  }
  function openRun(id: number) {
    return task("open", async () => {
      const run = await api<Trace & Run & { graph: Graph }>("flows?run=" + id);
      if (!loadDraft({ name: run.name, graph: run.graph })) return;
      show(run);
      pick(run.case);
      search(data?.cases.some((c) => c.id === run.case) ? "" : run.key);
      say(
        "Recorded execution · " +
          run.key +
          ". Use Preview to run this definition again.",
      );
    });
  }
  function rehearse() {
    return task("rehearse", async () => {
      invalidate();
      palette(false);
      switchTo("test");
      const [id, version] = baseline.split(".").map(Number);
      const result = await api<Report>("flows", {
        op: "rehearse",
        ...definition,
        q: query,
        ...(id ? { baseline: { id, version } } : {}),
      });
      publish(result);
      select(undefined);
    });
  }
  function preview() {
    if (!current) return;
    return task("preview", async () => {
      invalidate();
      switchTo("test");
      palette(false);
      const result = await api<Trace>("flows", {
        op: "preview",
        ...definition,
        case: current.id,
      });
      show(result);
      highlight(undefined);
    });
  }
  function apply() {
    if (!current || !trace?.ticket || !write) return;
    return task("run", async () => {
      confirm.current?.close();
      const receipt = await api<{ effects: number; id: number }>("flows", {
        op: "run",
        ...definition,
        case: current.id,
        ticket: trace.ticket,
      });
      show({ ...trace, id: receipt.id, ticket: null });
      say(
        "Run #" +
          receipt.id +
          " applied " +
          receipt.effects +
          " local change" +
          (receipt.effects === 1 ? "" : "s") +
          ".",
      );
      await desk.load();
    });
  }
  function imported(input: File) {
    return task("import", async () => {
      const value = await readFile(input);
      if ("source" in value) {
        inspect(value);
        invalidate();
        redraw();
        choose(undefined);
      } else loadDraft(value);
    });
  }
  return {
    draft,
    graph,
    current,
    connectIntake: () => desk.go("connections"),
    report,
    rehearse,
    closeReport: () => publish(undefined),
    baseline,
    compare,
    trace,
    step,
    highlight,
    external,
    tab,
    selected,
    choose,
    node,
    busy,
    error,
    notice,
    data,
    write,
    change,
    mutate,
    add,
    drop,
    duplicate,
    connect,
    undo,
    canUndo: !!before.length,
    canRedo: !!after.length,
    layout: () => change({ graph: arrange(graph) }, true),
    query,
    filter: (q: string) => {
      search(q);
      changeCase(-1);
    },
    pick: changeCase,
    save,
    open,
    openRun,
    loadDraft,
    preview,
    apply,
    canvasVersion,
    full,
    expand,
    adding,
    palette,
    confirm,
    file,
    imported,
    switchTo,
    returnToFlow: () => {
      inspect(undefined);
      choose(undefined);
      redraw();
      invalidate();
    },
  };
}
export type Editor = ReturnType<typeof useEditor>;
