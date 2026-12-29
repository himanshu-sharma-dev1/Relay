import { useEffect, useRef, useState } from "react";
import { CopyPlus, Download, Play, Upload, X, Save } from "lucide-react";
import { title } from "../api";
import {
  Page,
  useData,
  mutable,
  openCase,
  type PageProps,
} from "../operations/shared";
import {
  cloneScenario,
  exportJson,
  type Library,
  type Saved,
  type Pack,
  type Report,
  type Scenario,
} from "./model";
import Editor from "./Editor";
import Suite from "./Suite";
import "./studio.css";

type Tab = "editor" | "suite";
export default function Studio({ desk }: PageProps) {
  const target = desk.entry?.match(/^suite-(\d+)$/)?.[1];
  const { data, busy, error, post } = useData<Library>(
    target ? "studio?suite=" + target : "studio",
    desk,
  );
  const restore = desk.studioDraft.current;
  const [local, set] = useState<Pack | undefined>(restore?.pack),
    [index, select] = useState(restore?.index ?? 0),
    [tab, show] = useState<Tab>("editor");
  const [report, update] = useState<Report>(),
    [saved, pick] = useState<Saved | undefined>(restore?.saved);
  const [dirty, changed] = useState(Boolean(restore)),
    [name, rename] = useState(restore?.name ?? ""),
    [message, say] = useState(""),
    [issue, alert] = useState("");
  const [token, newToken] = useState(() => crypto.randomUUID());
  const upload = useRef<HTMLInputElement>(null);
  const initialized = useRef(!!restore);
  const first = desk.entry !== "examples" && !initialized.current;
  useEffect(() => {
    if (!data || !first) return;
    initialized.current = true;
    if (data.selected) {
      set(data.selected.pack);
      pick(data.selected);
      rename(data.selected.name);
      desk.remember("suite-" + data.selected.id);
    } else if (target)
      alert("That collection is unavailable. Showing Relay examples.");
  }, [data, first, target]);
  const pack =
    local ?? (first ? data?.selected?.pack : undefined) ?? data?.pack;
  const item = pack?.cases[index];
  useEffect(() => {
    // Hold an unsaved draft in this tab, never in persistent browser storage.
    desk.studioDraft.current =
      dirty && pack ? { pack, index, name, saved } : undefined;
  }, [desk.studioDraft, dirty, pack, index, name, saved]);
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function edit(i: number) {
    if (tab === "suite")
      upload.current?.closest(".workspace-page")?.scrollTo({ top: 0 });
    select(i);
    show("editor");
    newToken(crypto.randomUUID());
    say("");
  }
  function change(next: Pack) {
    set(next);
    changed(true);
    update(undefined);
    say("");
    alert("");
    newToken(crypto.randomUUID());
  }
  function patch(p: Partial<Scenario>) {
    if (pack && item)
      change({
        ...pack,
        cases: pack.cases.map((item, i) =>
          i === index ? { ...item, ...p } : item,
        ),
      });
  }
  function replace(next: Pack, suite?: Saved) {
    set(next);
    pick(suite);
    desk.remember(suite ? "suite-" + suite.id : "examples");
    edit(0);
    update(undefined);
    changed(false);
    alert("");
    rename(suite?.name ?? "");
  }
  const discard = () =>
    !dirty || window.confirm("Replace the unsaved changes in this test suite?");
  async function choose(value: string) {
    if (!data || !discard()) return;
    if (!value) {
      replace(data.pack);
      return;
    }
    const result = await post<Saved & { pack: Pack }>(
      { operation: "load", id: Number(value) },
      false,
    );
    if (result) replace(result.pack, result);
  }
  async function run(imported?: unknown, capture = false) {
    if (capture && !discard()) return;
    alert("");
    say("");
    const result = await post<Report>(
      capture
        ? { operation: "capture-fielddesk" }
        : { operation: "run", pack: imported ?? pack },
      false,
    );
    if (!result) return;
    if (imported || capture) {
      replace(result.pack);
      changed(true);
      say(
        capture
          ? "Built a draft from up to 30 recent Fielddesk checks, one per request. Names and IDs are replaced. Ages use 299 or 300 seconds to preserve the deadline. Review the expected outcomes before saving."
          : "Loaded a local suite. Save it to share with your workspace.",
      );
    }
    upload.current?.closest(".workspace-page")?.scrollTo({ top: 0 });
    update(result);
    show("suite");
  }
  async function read(file?: File) {
    if (!file || !discard()) return;
    if (file.size > 120000) {
      alert("Choose a JSON file up to 120 KB.");
      return;
    }
    try {
      const imported = JSON.parse(await file.text());
      if (!imported || typeof imported !== "object") throw Error();
      await run(imported);
    } catch {
      alert("Choose a valid scenario JSON file.");
    }
  }
  async function save(name: string, overwrite: boolean) {
    const ref =
      overwrite && saved ? { id: saved.id, version: saved.version } : {};
    const next = await post<Saved>({
      operation: "save-suite",
      pack,
      name,
      ...ref,
    });
    if (next) {
      pick(next);
      desk.remember("suite-" + next.id);
      changed(false);
      rename(next.name);
      say("Saved " + next.name + " · v" + next.version);
    }
  }
  async function send() {
    const r = await post<{ id: number; key: string }>(
      { operation: "save-case", case: item, token },
      false,
    );
    if (r) {
      openCase(desk, r.key, r.id);
    }
  }
  return (
    <Page
      desk={desk}
      title="Scenario studio"
      subtitle="Test the same evidence rules that run in the inbox. Use synthetic data only."
      loading={!data}
      error={issue || error}
      tools={
        <div className="toolbar">
          <input
            ref={upload}
            type="file"
            hidden
            accept=".json"
            aria-label="Import suite file"
            onChange={(e) => {
              read(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {desk.box?.personal && desk.box.connection === "Fielddesk" && (
            <button
              disabled={busy || !data}
              onClick={() => run(undefined, true)}
              title="Replay saved Fielddesk checks with synthetic identifiers"
            >
              <CopyPlus /> Capture returns
            </button>
          )}
          <button disabled={busy} onClick={() => upload.current?.click()}>
            <Upload />
            Import
          </button>
          <button
            disabled={!pack || busy}
            onClick={() => exportJson("relay-scenarios", pack)}
          >
            <Download />
            Export JSON
          </button>
          <button
            disabled={busy || !pack}
            className="primary"
            onClick={() => run()}
          >
            <Play />
            Run suite
          </button>
        </div>
      }
    >
      {pack && item && (
        <div className="studio">
          <div className="between studio-tabs">
            <div className="inline">
              <button
                aria-pressed={tab === "editor"}
                onClick={() => show("editor")}
              >
                Editor
              </button>
              <button
                aria-pressed={tab === "suite"}
                onClick={() => show("suite")}
              >
                Test suite <code>{pack.cases.length}</code>
              </button>
            </div>
            <div className="inline">
              <select
                aria-label="Test collection"
                disabled={busy}
                value={saved?.id ?? ""}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">
                  {!saved && dirty ? "Local draft" : "Relay examples"}
                </option>
                {data?.saved.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.name} · v{s.version}
                  </option>
                ))}
              </select>
              {dirty && (
                <button
                  onClick={() => {
                    if (discard() && data) replace(data.pack);
                  }}
                >
                  Reset draft
                </button>
              )}
            </div>
          </div>
          {message && (
            <p role="status" className="notice">
              {message}
            </p>
          )}
          {tab === "editor" ? (
            <>
              <div className="toolbar scenario-pick">
                <select
                  aria-label="Scenario preset"
                  value={index}
                  onChange={(e) => edit(Number(e.target.value))}
                >
                  {pack.cases.map((c, i) => (
                    <option value={i} key={i}>
                      {String(i + 1).padStart(2, "0")} · {title(c.case_id)}
                    </option>
                  ))}
                </select>
                <button
                  disabled={pack.cases.length >= 30}
                  onClick={() => {
                    change(cloneScenario(item, pack));
                    edit(pack.cases.length);
                  }}
                >
                  <CopyPlus />
                  Duplicate
                </button>
                <button
                  className="icon"
                  aria-label="Remove scenario"
                  disabled={pack.cases.length < 2}
                  onClick={() => {
                    change({
                      ...pack,
                      cases: pack.cases.filter((_, i) => i !== index),
                    });
                    edit(Math.max(0, index - 1));
                  }}
                >
                  <X />
                </button>
                {mutable(desk) && (
                  <button className="save-draft" onClick={() => show("suite")}>
                    <Save />
                    Save suite
                  </button>
                )}
              </div>
              <Editor
                item={item}
                change={patch}
                busy={busy}
                send={
                  desk.box?.role === "demo" ||
                  (desk.box?.training && mutable(desk))
                    ? send
                    : undefined
                }
              />
            </>
          ) : (
            <Suite
              pack={pack}
              report={report}
              save={mutable(desk) ? save : undefined}
              saved={saved}
              select={edit}
              draft={name}
              rename={rename}
              busy={busy}
            />
          )}
        </div>
      )}
    </Page>
  );
}
