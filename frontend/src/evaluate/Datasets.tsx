import { useState } from "react";
import {
  ArrowUpRight,
  Database,
  Save,
  Copy,
  Trash2,
  Upload,
  Plus,
  Download,
  FileSpreadsheet,
  BookOpen,
} from "lucide-react";
import { stamp } from "../api";
import { Frame, kinds, saveFile, type Kind } from "../workbench/shared";
import { useData, type PageProps } from "../operations/shared";
import type { State } from "../projects/types";
import type { Collection, Dataset } from "./types";
import {
  blank,
  examples,
  exportCSV,
  decode,
  draft,
  fromFile,
  type Draft,
} from "./files";
import "./evaluation.css";
export default function Datasets({ desk }: PageProps) {
  const library = useData<Collection>("datasets", desk);
  const [selection, select] = useState<number | null>();
  const active =
    selection === null
      ? undefined
      : (library.data?.datasets.find((d) => d.id === selection) ??
        library.data?.datasets[0]);
  const [editing, edit] = useState(false);
  const [copy, source] = useState<Dataset>();
  function compose(d?: Dataset) {
    source(d);
    select(null);
    edit(true);
  }
  return (
    <Frame
      title="Datasets"
      category="Evaluate / Test cases"
      description="Define what a correct response looks like, including cases that should be held for review."
      busy={library.busy}
      error={library.error}
      tools={
        <>
          <button onClick={() => desk.go("experiments")}>
            Experiments <ArrowUpRight />
          </button>
          <button
            className="primary"
            disabled={editing}
            onClick={() => compose()}
          >
            <Plus />
            New dataset
          </button>
        </>
      }
    >
      <div className="wb-layout">
        <aside className="wb-list wb-card">
          <h3>Saved datasets</h3>
          {library.data?.datasets.map((d) => (
            <button
              key={d.id}
              disabled={editing}
              aria-pressed={d.id === active?.id}
              onClick={() => select(d.id)}
            >
              <Database />
              <span>
                <b>{d.name}</b>
                <small>
                  {kinds[d.project]} · {d.cases.length} cases
                </small>
              </span>
            </button>
          ))}
          {!library.data?.datasets.length && (
            <p>Create a dataset from examples, a file or your own questions.</p>
          )}
        </aside>
        {editing ? (
          <Editor
            desk={desk}
            seed={copy}
            cancel={() => {
              edit(false);
              select(undefined);
            }}
            busy={library.busy}
            save={async (body) => {
              const record = await library.post<Dataset>({
                op: "save",
                ...body,
              });
              if (record) {
                select(record.id);
                edit(false);
              }
            }}
          />
        ) : active ? (
          <section className="wb-stack">
            <div className="wb-card wb-stack">
              <div className="wb-row">
                <h3>{active.name}</h3>
                <small>
                  {stamp(active.created)} · {kinds[active.project]}
                </small>
              </div>
              <div className="wb-row start">
                <button onClick={() => compose(active)}>
                  <Copy />
                  Edit a copy
                </button>
                <button
                  onClick={() => saveFile("relay-cases-" + active.id, active)}
                >
                  <Download />
                  JSON
                </button>
                <button
                  onClick={() =>
                    exportCSV(
                      "relay-cases-" + active.id,
                      active.cases.map(draft),
                    )
                  }
                >
                  <FileSpreadsheet />
                  CSV
                </button>
              </div>
              <p>
                Saved datasets are frozen. A copy keeps earlier experiments
                reproducible.
              </p>
            </div>
            {active.cases.map((c, i) => (
              <article key={i} className="wb-card wb-stack">
                <div className="wb-row">
                  <b>
                    {i + 1}. {c.name}
                  </b>
                  <span className={c.passed ? "pj-ok" : "pj-hold"}>
                    {c.passed ? "Expect pass" : "Expect hold"}
                  </span>
                </div>
                <pre>{c.text || "Build record " + c.key}</pre>
                <div className="wb-row start">
                  {Object.entries(c.expect).map(([k, v]) => (
                    <code key={k}>
                      {k} = {String(v)}
                    </code>
                  ))}
                  {c.contains && <small>Must include “{c.contains}”</small>}
                </div>
              </article>
            ))}
          </section>
        ) : (
          <section className="wb-card wb-empty">
            <Database />
            <h3>Teach Relay how to grade your agent</h3>
            <p>
              Provide a prompt, the fields you expect and a pass or hold
              verdict. You can start with the built-in cases.
            </p>
            <button onClick={() => compose()}>Create test cases</button>
          </section>
        )}
      </div>
    </Frame>
  );
}
function Editor({
  desk,
  seed,
  cancel,
  busy,
  save,
}: PageProps & {
  seed?: Dataset;
  cancel: () => void;
  busy: boolean;
  save: (body: object) => Promise<void>;
}) {
  const [name, rename] = useState(seed ? seed.name + " copy" : "");
  const [task, choose] = useState<Kind>(seed?.project ?? "assistant");
  const [rows, fill] = useState<Draft[]>(seed?.cases.map(draft) ?? [blank()]);
  const [at, select] = useState(0),
    [error, warn] = useState("");
  const state = useData<State>("projects", desk);
  const row = rows[at];
  function update(patch: Partial<Draft>) {
    fill(rows.map((r, i) => (i === at ? { ...r, ...patch } : r)));
  }
  function append(r: Draft) {
    fill([...rows, r]);
    select(rows.length);
  }
  function replace(next: Draft[]) {
    fill(next);
    select(0);
    warn("");
  }
  async function submit() {
    try {
      warn("");
      await save({ name, project: task, cases: rows.map(decode) });
    } catch (e) {
      warn((e as Error).message);
    }
  }
  return (
    <section className="wb-card wb-stack">
      <div className="wb-two">
        <label>
          Dataset name
          <input
            maxLength={90}
            value={name}
            placeholder="Delivery policy checks"
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        <label>
          Task
          <select
            aria-label="Dataset task"
            value={task}
            onChange={(e) => {
              choose(e.target.value as Kind);
              replace([blank()]);
            }}
          >
            {Object.entries(kinds).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="wb-row start">
        {task !== "devops" && (
          <button onClick={() => replace(examples[task])}>
            <BookOpen />
            Load {task === "assistant" ? "Fielddesk" : task} examples
          </button>
        )}
        <label className="eval-file">
          <span>
            <Upload /> Import CSV or JSON
          </span>
          <input
            type="file"
            accept=".json,.csv"
            aria-label="Import cases"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                replace(await fromFile(file, task));
              } catch (ex) {
                warn((ex as Error).message);
              }
            }}
          />
        </label>
        <button
          onClick={() =>
            exportCSV(
              "relay-template",
              task === "devops" ? [blank()] : examples[task],
            )
          }
        >
          CSV template
        </button>
      </div>
      <p>
        Changing the task or loading a file or examples replaces these draft
        rows. Import up to 20 cases. Each row can have a name, text or build
        key, expected fields, verdict and phrase.
      </p>
      <div className="wb-row start eval-tabs">
        {rows.map((r, i) => (
          <button key={i} aria-pressed={at === i} onClick={() => select(i)}>
            {i + 1}. {r.name || "New case"}
          </button>
        ))}
        <button disabled={rows.length >= 20} onClick={() => append(blank())}>
          <Plus />
          Add case
        </button>
      </div>
      <div className="wb-indent">
        <div className="wb-row">
          <b>
            Case {at + 1} of {rows.length}
          </b>
          <div className="wb-row">
            <button
              aria-label="Duplicate case"
              disabled={rows.length >= 20}
              onClick={() => append({ ...row, name: row.name + " copy" })}
            >
              <Copy />
            </button>
            <button
              aria-label="Remove case"
              disabled={rows.length === 1}
              onClick={() => {
                fill(rows.filter((_, i) => i !== at));
                select(Math.max(0, at - 1));
              }}
            >
              <Trash2 />
            </button>
          </div>
        </div>
        <label>
          Case name
          <input
            value={row.name}
            onChange={(e) => update({ name: e.target.value })}
            maxLength={120}
          />
        </label>
        {task === "devops" ? (
          <label>
            Inspected build
            <select
              value={row.key}
              onChange={(e) => update({ key: e.target.value })}
            >
              <option value="">Select a build</option>
              {state.data?.items
                .filter((b) => b.project === "devops")
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
            </select>
          </label>
        ) : (
          <label>
            Input text
            <textarea
              rows={4}
              maxLength={6000}
              value={row.text}
              onChange={(e) => update({ text: e.target.value })}
            />
          </label>
        )}
        <label>
          Expected JSON fields
          <textarea
            className="eval-code"
            rows={2}
            placeholder='{"team":"Billing"}'
            value={row.expect}
            onChange={(e) => update({ expect: e.target.value })}
          />
        </label>
        <div className="wb-two">
          <label>
            Required phrase
            <input
              placeholder="Optional, case insensitive"
              maxLength={400}
              value={row.contains}
              onChange={(e) => update({ contains: e.target.value })}
            />
          </label>
          <label>
            Expected verdict
            <select
              value={row.passed ? "pass" : "hold"}
              onChange={(e) => update({ passed: e.target.value === "pass" })}
            >
              <option value="pass">Pass all checks</option>
              <option value="hold">Hold for review</option>
            </select>
          </label>
        </div>
      </div>
      {error && <div role="alert">{error}</div>}
      <div className="wb-row end">
        <button onClick={cancel}>Cancel</button>
        <button
          className="primary"
          onClick={submit}
          disabled={busy || !name.trim()}
        >
          <Save />
          Save dataset
        </button>
      </div>
    </section>
  );
}
