import { useState } from "react";
import {
  Archive,
  BookOpen,
  FileText,
  Plus,
  Search,
  Upload,
  RotateCcw,
  ArrowUpRight,
} from "lucide-react";
import { api, stamp } from "../api";
import { useData, type PageProps } from "../operations/shared";
import { Frame, Tabs, type Knowledge, type Source } from "./shared";

type Passage = { ref: string; title: string; text: string };
type DocumentView = Source & { pieces: string[] };
export default function KnowledgeBase({ desk }: PageProps) {
  const { data, post, error, busy } = useData<Knowledge>("knowledge", desk);
  const [tab, show] = useState<"Documents" | "Archive">("Documents");
  const [q, query] = useState(""),
    [filter, find] = useState("");
  const [name, title] = useState(""),
    [body, write] = useState(""),
    [message, say] = useState("");
  const [adding, add] = useState(false),
    [doc, open] = useState<DocumentView>(),
    [matches, set] = useState<Passage[]>();
  const docs = data?.documents || [],
    active = docs.filter((d) => !d.archived);
  async function inspect(id: number) {
    try {
      const d = await api<DocumentView>("knowledge?id=" + id);
      open(d);
      add(false);
      set(undefined);
      say("");
    } catch (e) {
      say((e as Error).message);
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
      await inspect(d.id);
    }
  }
  function begin() {
    add(true);
    open(undefined);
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
      open(undefined);
    }
  }
  return (
    <Frame
      category="Build / Retrieval"
      title="Knowledge base"
      description={
        active.length +
        " active documents · " +
        active.reduce((s, d) => s + d.chunks, 0) +
        " passages · local keyword search"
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
      busy={busy}
    >
      <div className="wb-layout">
        <aside className="wb-card wb-list">
          <Tabs
            tabs={["Documents", "Archive"] as const}
            value={tab}
            onChange={show}
          />
          <input
            aria-label="Filter documents"
            placeholder="Filter by title"
            value={filter}
            onChange={(e) => find(e.target.value)}
          />
          {docs
            .filter(
              (d) =>
                d.archived === (tab === "Archive") &&
                d.title.toLowerCase().includes(filter.toLowerCase()),
            )
            .map((d) => (
              <button
                key={d.id}
                aria-pressed={doc?.id === d.id}
                onClick={() => inspect(d.id)}
              >
                <FileText />
                <span>
                  <b>{d.title}</b>
                  <small>
                    {d.chunks} passages · {stamp(d.created)}
                  </small>
                </span>
              </button>
            ))}
          {!docs.length && (
            <p>
              Attach policies, runbooks or product notes to an agent. Only the
              matching passages go to Gemini when you run it.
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
              <h3>{matches.length} matching passages</h3>
              {!matches.length && (
                <p>Try a specific term from an active document.</p>
              )}
              {matches.map((m) => (
                <div className="wb-passage" key={m.ref}>
                  <small>
                    {m.ref} · {m.title}
                  </small>
                  <p>{m.text}</p>
                </div>
              ))}
            </section>
          )}
          {doc && (
            <section className="wb-card wb-stack">
              <div className="wb-row">
                <h3>{doc.title}</h3>
                <button
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await post({
                        op: doc.archived ? "restore" : "archive",
                        id: doc.id,
                      })
                    ) {
                      open(undefined);
                      show(doc.archived ? "Documents" : "Archive");
                    }
                  }}
                >
                  {doc.archived ? <RotateCcw /> : <Archive />}
                  {doc.archived ? "Restore" : "Archive document"}
                </button>
              </div>
              <p>
                {doc.length.toLocaleString()} characters · {doc.chunks}{" "}
                passages. Archived sources must be restored before an attached
                agent can use them.
              </p>
              {doc.pieces.map((p, i) => (
                <div className="wb-passage" key={i}>
                  <small>
                    D{doc.id}.{i + 1}
                  </small>
                  <p>{p}</p>
                </div>
              ))}
            </section>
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
            !doc && (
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
      </div>
    </Frame>
  );
}
