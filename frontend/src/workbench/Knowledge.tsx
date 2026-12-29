import RecordSplit from "./RecordSplit";
import { useState } from "react";
import {
  BookOpen,
  FileText,
  Plus,
  Search,
  Upload,
  ArrowUpRight,
} from "lucide-react";
import { stamp } from "../api";
import { useData, type PageProps } from "../operations/shared";
import { Frame, Tabs, type Knowledge, type Source } from "./shared";
import SourceHistory from "./SourceHistory";

type Passage = { ref: string; title: string; text: string };
type Tab = "Documents" | "Archive";
export default function KnowledgeBase({ desk }: PageProps) {
  const { data, refreshing, post, error, busy } = useData<Knowledge>(
    "knowledge",
    desk,
  );
  const target = desk.entry?.match(/^D(\d+)(?:\.(\d+))?$/);
  const [requested, show] = useState<Tab>();
  const [selected, pick] = useState<number | undefined>(() =>
    target ? Number(target[1]) : undefined,
  );
  const [anchor, point] = useState(target?.[2] ? target[0] : undefined);
  const [q, query] = useState(""),
    [filter, find] = useState("");
  const [name, title] = useState(""),
    [body, write] = useState(""),
    [message, say] = useState("");
  const [adding, add] = useState(false),
    [matches, set] = useState<Passage[]>();
  const docs = data?.documents || [],
    active = docs.filter((d) => !d.archived);
  const passages = active.reduce((s, d) => s + d.chunks, 0);
  const tab =
    requested ??
    (docs.find((d) => d.id === selected)?.archived ? "Archive" : "Documents");
  const visible = docs.filter(
    (d) =>
      d.archived === (tab === "Archive") &&
      d.title.toLowerCase().includes(filter.toLowerCase()),
  );
  const id = selected ?? visible[0]?.id;
  function inspect(id?: number, passage?: string) {
    pick(id);
    point(passage);
    desk.remember(passage ?? (id ? "D" + id : undefined));
    add(false);
    set(undefined);
    say("");
  }
  function browse(name: Tab) {
    show(name);
    find("");
    inspect();
  }
  function jump(ref: string) {
    show("Documents");
    find("");
    inspect(Number(ref.slice(1).split(".")[0]), ref);
  }
  async function archive(doc: Source) {
    if (await post({ op: doc.archived ? "restore" : "archive", id: doc.id })) {
      browse(doc.archived ? "Documents" : "Archive");
      inspect(doc.id);
    }
  }
  async function load(file: File) {
    if (file.size > 120000) {
      say("Choose a text file up to 30,000 characters.");
      return;
    }
    const text = await file.text();
    if (text.length > 30000 || text.includes("\u0000")) {
      say("Use plain text up to 30,000 characters.");
      return;
    }
    write(text);
    title(file.name.slice(0, 120));
    say("");
  }
  async function save() {
    const d = await post<Source>({ op: "add", title: name, text: body });
    if (d) {
      write("");
      title("");
      find("");
      show("Documents");
      inspect(d.id);
    }
  }
  function begin() {
    add(true);
    say("");
    set(undefined);
  }
  async function search() {
    const result = await post<{ matches: Passage[] }>(
      { op: "search", query: q },
      false,
    );
    if (result) {
      set(result.matches);
      add(false);
    }
  }
  return (
    <Frame
      loading={!data}
      retry={() => desk.load()}
      category="Build / Retrieval"
      title="Knowledge base"
      description={
        active.length +
        (active.length === 1 ? " active document · " : " active documents · ") +
        passages +
        (passages === 1
          ? " passage · local keyword search"
          : " passages · local keyword search")
      }
      tools={
        <>
          <button onClick={() => desk.go("agents")}>
            Agent studio <ArrowUpRight />
          </button>
          <button className="primary" onClick={begin}>
            <Plus />
            Add document
          </button>
        </>
      }
      error={error || message}
      busy={refreshing || busy}
    >
      <RecordSplit label="documents" active={target?.[1]}>
        <aside className="wb-card wb-list">
          <Tabs
            tabs={["Documents", "Archive"] as const}
            value={tab}
            onChange={browse}
          />
          <input
            aria-label="Filter documents"
            placeholder="Filter by title"
            value={filter}
            onChange={(e) => {
              find(e.target.value);
              inspect();
            }}
          />
          {visible.map((d) => (
            <button
              key={d.id}
              aria-pressed={!adding && !matches && id === d.id}
              onClick={() => inspect(d.id)}
            >
              <FileText />
              <span>
                <b>{d.title}</b>
                <small>
                  {d.chunks} {d.chunks === 1 ? "passage" : "passages"} ·{" "}
                  {stamp(d.created)}
                </small>
              </span>
            </button>
          ))}
          {data && docs.length > 0 && !visible.length && (
            <p>
              {filter
                ? "No matching titles."
                : tab === "Archive"
                  ? "No archived documents."
                  : "No active documents."}
            </p>
          )}
          {data && !docs.length && (
            <p>
              Attach policies, runbooks or product notes to an agent. Only the
              matching passages are included in the model input.
            </p>
          )}
        </aside>
        <div className="wb-stack">
          <form
            className="wb-card wb-row wb-search"
            onSubmit={(e) => {
              e.preventDefault();
              search();
            }}
          >
            <Search />
            <input
              aria-label="Search knowledge"
              placeholder="Test retrieval before running an agent…"
              value={q}
              onChange={(e) => query(e.target.value)}
              maxLength={500}
            />
            <button disabled={!q.trim() || busy}>Search</button>
          </form>
          {matches && (
            <section className="wb-card wb-stack">
              <h3>
                {matches.length} matching{" "}
                {matches.length === 1 ? "passage" : "passages"}
              </h3>
              {!matches.length && (
                <p>Try a specific term from an active document.</p>
              )}
              {matches.map((m) => (
                <div className="wb-passage" key={m.ref}>
                  <div className="wb-row">
                    <small>
                      {m.ref} · {m.title}
                    </small>
                    <button onClick={() => jump(m.ref)}>
                      Open {m.ref} <ArrowUpRight />
                    </button>
                  </div>
                  <p>{m.text}</p>
                </div>
              ))}
            </section>
          )}
          {!adding && !matches && id !== undefined && (
            <SourceHistory
              key={id + "-" + (anchor ?? "")}
              desk={desk}
              id={id}
              initial={anchor}
              busy={busy}
              onArchive={archive}
            />
          )}
          {adding ? (
            <section className="wb-card wb-stack">
              <div className="wb-row">
                <h3>Add a source</h3>
                <button className="plain" onClick={() => add(false)}>
                  Close
                </button>
              </div>
              <label
                className="wb-drop"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files[0];
                  if (f) load(f);
                }}
              >
                <Upload /> Drop a text file or browse
                <input
                  type="file"
                  aria-label="Upload reference file"
                  accept=".txt,.md,.csv,.json"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) load(f);
                  }}
                />
              </label>
              <label>
                Document title
                <input
                  value={name}
                  maxLength={120}
                  onChange={(e) => title(e.target.value)}
                  placeholder="After-hours dispatch policy"
                />
              </label>
              <label>
                Source text
                <textarea
                  rows={10}
                  maxLength={30000}
                  value={body}
                  placeholder="Paste non-sensitive text or choose a file."
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              <div className="wb-row">
                <small>
                  {body.length.toLocaleString()} / 30,000 characters
                </small>
                <button
                  className="primary"
                  disabled={busy || !name.trim() || !body.trim()}
                  onClick={save}
                >
                  Index document
                </button>
              </div>
            </section>
          ) : (
            !matches &&
            !!data &&
            id === undefined &&
            tab === "Documents" &&
            !filter && (
              <section className="wb-card wb-empty">
                <BookOpen />
                <h3>Give your agents a source to cite</h3>
                <p>
                  Import Markdown, text, CSV or JSON. Search here to see what an
                  agent can retrieve, then choose the documents in Agent studio.
                </p>
                <button onClick={begin}>Import a source</button>
              </section>
            )
          )}
        </div>
      </RecordSplit>
    </Frame>
  );
}
