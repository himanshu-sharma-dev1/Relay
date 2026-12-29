import { useEffect, useRef, useState } from "react";
import { Archive, ArrowUpRight, BookOpenCheck, RotateCcw } from "lucide-react";
import { stamp } from "../api";
import type { Run } from "../projects/types";
import { RequestState, useData, type PageProps } from "../operations/shared";
import type { Source } from "./shared";
import "./source-history.css";

type Evidence = Pick<Run, "id" | "created" | "passed" | "agent"> & {
  passages: string[];
  cited: string | null;
};
type DocumentView = Source & { pieces: string[]; evidence: Evidence[] };
type Props = PageProps & {
  id: number;
  initial?: string;
  busy: boolean;
  onArchive: (doc: Source) => void;
};

function History({
  desk,
  events,
  focus,
}: PageProps & {
  events: Evidence[];
  focus: (ref: string) => void;
}) {
  const [mode, show] = useState("Retrieved");
  const [all, expand] = useState(false);
  const counts = {
    Retrieved: events.length,
    Cited: events.filter((e) => e.cited).length,
    Uncited: events.filter((e) => !e.cited).length,
    "Needs review": events.filter((e) => !e.passed).length,
  };
  const rows = events.filter(
    (e) =>
      mode === "Retrieved" ||
      (mode === "Cited" && e.cited) ||
      (mode === "Uncited" && !e.cited) ||
      (mode === "Needs review" && !e.passed),
  );
  return (
    <section
      className="wb-card wb-stack source-history"
      aria-label="Retrieval history"
    >
      <div className="wb-row">
        <h3>
          <BookOpenCheck /> Retrieval history
        </h3>
        <small>Across your latest 100 runs</small>
      </div>
      {!events.length ? (
        <p>
          No recent run retrieved this source. Attach it to an agent, enable
          document search and try a question about this text.
        </p>
      ) : (
        <>
          <div
            className="source-counters"
            role="group"
            aria-label="Filter retrieval history"
          >
            {Object.entries(counts).map(([name, count]) => (
              <button
                key={name}
                aria-pressed={mode === name}
                onClick={() => {
                  show(name);
                  expand(false);
                }}
              >
                <span>{name}</span>
                <b>{count}</b>
              </button>
            ))}
          </div>
          <p>
            Retrieved means a passage was selected for a run. Cited means the
            answer named a matching passage. The run checks are separate.
          </p>
          <div className="source-audit">
            {rows.slice(0, all ? rows.length : 3).map((e) => (
              <article key={e.id}>
                <div>
                  <b>
                    {e.agent
                      ? e.agent.name + " · v" + e.agent.version
                      : "Run #" + e.id}
                  </b>
                  <small>
                    {stamp(e.created)} ·{" "}
                    {e.passed ? "Checks passed" : "Needs review"}
                  </small>
                </div>
                <div className="source-refs">
                  {e.passages.map((ref) => (
                    <button
                      key={ref}
                      className={e.cited === ref ? "is-cited" : ""}
                      onClick={() => focus(ref)}
                    >
                      {e.cited === ref ? "Cited " : ""}
                      {ref}
                    </button>
                  ))}
                </div>
                <button onClick={() => desk.jump("traces", e.id)}>
                  Trace #{e.id} <ArrowUpRight />
                </button>
              </article>
            ))}
            {!rows.length && <p>No matching runs for this source.</p>}
          </div>
          {rows.length > 3 && (
            <button onClick={() => expand(!all)}>
              {all ? "Show latest three" : "Show all " + rows.length + " runs"}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export default function SourceHistory({
  desk,
  id,
  initial,
  busy,
  onArchive,
}: Props) {
  const { data: doc, error } = useData<DocumentView>(
    "knowledge?id=" + id,
    desk,
  );
  const [ref, set] = useState(initial);
  const passages = useRef<HTMLDivElement>(null);
  function reveal(value: string) {
    const element = passages.current?.querySelector<HTMLElement>(
      '[data-ref="' + value + '"]',
    );
    if (!element) return;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "nearest" });
  }
  useEffect(() => {
    if (initial && doc) reveal(initial);
  }, [initial, doc?.id]);
  if (!doc)
    return (
      <RequestState title="source" error={error} retry={() => desk.load()} />
    );
  return (
    <>
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <h3>{doc.title}</h3>
          <button disabled={busy} onClick={() => onArchive(doc)}>
            {doc.archived ? <RotateCcw /> : <Archive />}
            {doc.archived ? "Restore" : "Archive document"}
          </button>
        </div>
        <p>
          {doc.length.toLocaleString()} characters · {doc.chunks}{" "}
          {doc.chunks === 1 ? "passage" : "passages"}
          {doc.archived ? " · Archived. Restore to use in new runs." : ""}
        </p>
        <div ref={passages} className="wb-stack source-passages">
          {doc.pieces.map((piece, i) => {
            const name = "D" + doc.id + "." + (i + 1);
            return (
              <div
                className="wb-passage"
                data-ref={name}
                key={name}
                tabIndex={-1}
                aria-current={name === ref}
              >
                <small>{name}</small>
                <p>{piece}</p>
              </div>
            );
          })}
        </div>
      </section>
      <History
        desk={desk}
        events={doc.evidence}
        focus={(value) => {
          set(value);
          desk.remember(value);
          reveal(value);
        }}
      />
    </>
  );
}
