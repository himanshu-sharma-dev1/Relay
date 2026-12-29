import { useState } from "react";
import { ArrowUpRight, BookmarkPlus, Bot, Check, Save } from "lucide-react";
import { stamp } from "../api";
import { useData, type PageProps } from "../operations/shared";
import { duration } from "../observe/metrics";
import { Checks, Trace } from "../projects/Results";
import { price, type Run } from "../projects/types";
import type { Dataset } from "../evaluate/types";
export type Turn = { question: string; memory: number; run: Run };
export default function Answer({
  desk,
  turn,
  reuse,
}: { turn: Turn; reuse: (s: string) => void } & PageProps) {
  const { run: r, question, memory } = turn;
  const [mark, edit] = useState(false),
    [show, inspect] = useState(false);
  const fields = Object.entries(r.output).filter(
    ([k]) => !["answer", "citation"].includes(k),
  );
  const citation = r.output.citation;
  return (
    <article className="chat-exchange wb-stack">
      <div className="chat-user">{question}</div>
      <div className="chat-reply wb-stack">
        <header className="wb-row">
          <b>
            <Bot /> {r.agent?.name} · v{r.agent?.version}
          </b>
          <small>
            {stamp(r.created)} · {r.model}
          </small>
        </header>
        <div className="chat-text">
          {r.output.answer ||
            r.trace.find((s) => s.error)?.error ||
            "The agent did not return an answer."}
        </div>
        <div className="wb-row start">
          <strong className={r.passed ? "pj-ok" : "pj-hold"}>
            {r.passed ? "Checks passed" : "Needs review"}
          </strong>
          {fields.map(([field, v]) => (
            <code key={field}>
              {field} · {String(v)}
            </code>
          ))}
          {citation && <code>{citation}</code>}
        </div>
        {r.references?.map((ref) => (
          <details className="wb-passage" key={ref.ref}>
            <summary>
              {ref.ref === citation && <Check />} {ref.ref} · {ref.title}
            </summary>
            <p>{ref.text}</p>
            <button onClick={() => desk.jump("knowledge", ref.ref)}>
              Open {ref.ref} in Knowledge base <ArrowUpRight />
            </button>
          </details>
        ))}
        <div className="wb-row">
          <small>
            #{r.id} · {duration(r.ms)} · {price(r)} · {memory} prior{" "}
            {memory === 1 ? "turn" : "turns"}
          </small>
          <div className="wb-row">
            <button onClick={() => reuse(question)}>Reuse question</button>
            <button aria-expanded={show} onClick={() => inspect(!show)}>
              Trace & checks
            </button>
            <button onClick={() => edit(!mark)}>
              <BookmarkPlus />
              Make test case
            </button>
          </div>
        </div>
        {show && (
          <>
            <Checks run={r} />
            <Trace run={r} />
          </>
        )}
        {mark && <CaseForm desk={desk} turn={turn} />}
      </div>
    </article>
  );
}
function CaseForm({ desk, turn }: { turn: Turn } & PageProps) {
  const { post, error, busy } = useData<unknown>("datasets", desk);
  const [name, rename] = useState("Chat check · #" + turn.run.id),
    [text, write] = useState(turn.question);
  const [expected, check] = useState("{}"),
    [contains, phrase] = useState(""),
    [pass, verdict] = useState(true);
  const [note, warn] = useState(""),
    [saved, set] = useState<Dataset>();
  async function save() {
    warn("");
    let fields;
    try {
      fields = JSON.parse(expected || "{}");
    } catch {
      warn("Use a JSON object for expected fields.");
      return;
    }
    set(
      await post<Dataset>({
        op: "save",
        project: "assistant",
        name,
        cases: [
          {
            name,
            text,
            expect: fields,
            contains,
            passed: pass,
            source_run: text === turn.question ? turn.run.id : undefined,
          },
        ],
      }),
    );
  }
  return (
    <section className="wb-indent">
      {saved ? (
        <div className="wb-row">
          <b>Saved {saved.name}</b>
          <button onClick={() => desk.go("experiments")}>
            Compare versions <ArrowUpRight />
          </button>
        </div>
      ) : (
        <>
          <h3>Turn this question into a test</h3>
          <p>
            Write the expected answer yourself. Add any necessary context to the
            question because the dataset runs without chat memory.
          </p>
          <label>
            Test name
            <input
              value={name}
              onChange={(e) => rename(e.target.value)}
              maxLength={90}
            />
          </label>
          <label>
            Standalone question
            <textarea
              value={text}
              maxLength={6000}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <div className="wb-two">
            <label>
              Expected fields
              <input
                value={expected}
                onChange={(e) => check(e.target.value)}
                placeholder='{"team":"Dispatch"}'
              />
            </label>
            <label>
              Required words
              <input
                value={contains}
                onChange={(e) => phrase(e.target.value)}
                maxLength={400}
              />
            </label>
          </div>
          <div className="wb-row">
            <label className="wb-check">
              <input
                type="checkbox"
                checked={pass}
                onChange={(e) => verdict(e.target.checked)}
              />
              Expect all checks to pass
            </label>
            <button
              disabled={busy || !name.trim() || !text.trim()}
              onClick={save}
            >
              <Save />
              Save as dataset
            </button>
          </div>
          {(error || note) && <p role="alert">{error || note}</p>}
        </>
      )}
    </section>
  );
}
