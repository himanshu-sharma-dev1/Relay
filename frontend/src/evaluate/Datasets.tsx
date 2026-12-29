import RecordSplit from "../workbench/RecordSplit";
import { useEffect, useState } from "react";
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
import { api, stamp } from "../api";
import {
  Frame,
  MissingRecord,
  kinds,
  saveFile,
  type Kind,
} from "../workbench/shared";
import { useData, type PageProps } from "../operations/shared";
import type { State } from "../projects/types";
import type { Collection, Dataset } from "./types";
import {
  blank,
  examples,
  exportCSV,
  csvCase,
  decode,
  draft,
  fromFile,
  type Draft,
} from "./files";
import "./evaluation.css";
type Seed = Pick<Dataset, "name" | "project" | "cases">;
export default function Datasets({ desk }: PageProps) {
  const library = useData<Collection>("datasets", desk);
  const [selection, select] = useState<number | null | undefined>(
    () => Number(desk.entry) || undefined,
  );
  const active =
    selection === null
      ? undefined
      : selection
        ? library.data?.datasets.find((d) => d.id === selection)
        : library.data?.datasets[0];
  const [editing, edit] = useState(false);
  const [copy, source] = useState<Seed>();
  const [problem, warn] = useState("");
  const [preparing, load] = useState(false);
  const fromTrace = desk.entry?.match(/^trace-(\d+)$/);
  const fromReturns = desk.entry?.match(/^returns-([0-9]+(?:,[0-9]+){0,19})$/);
  const capture =
    fromReturns ??
    fromTrace ??
    desk.entry?.match(/^capture-(support|invoice|devops)-([A-Za-z0-9_-]+)$/);
  useEffect(() => {
    if (!capture) return;
    const ctrl = new AbortController();
    load(true);
    api<Seed>(
      fromReturns ? "return-trials?batch=" + fromReturns[1] : "datasets",
      fromReturns
        ? undefined
        : fromTrace
          ? { op: "trace", run: +fromTrace[1] }
          : { op: "capture", project: capture[1], key: capture[2] },
      ctrl.signal,
    )
      .then((seed) => {
        if (!ctrl.signal.aborted) {
          source(seed);
          select(null);
          edit(true);
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) warn(e.message);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) load(false);
      });
    return () => ctrl.abort();
  }, [desk.entry]);
  function compose(d?: Dataset) {
    source(d);
    select(null);
    edit(true);
  }
  return (
    <Frame
      loading={!library.data}
      retry={() => desk.load()}
      title="Datasets"
      category="Evaluate / Test cases"
      description="Define what a correct response looks like, including cases that should be held for review."
      busy={library.busy || library.refreshing || preparing}
      error={library.error || problem}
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
      <RecordSplit label="datasets" active={desk.entry}>
        <aside className="wb-list wb-card">
          <h3>Saved datasets</h3>
          {library.data?.datasets.map((d) => (
            <button
              key={d.id}
              disabled={editing}
              aria-pressed={d.id === active?.id}
              onClick={() => {
                select(d.id);
                desk.remember(d.id);
              }}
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
        {preparing ? (
          <p>Reading the original source…</p>
        ) : editing ? (
          <Editor
            desk={desk}
            captured={!!capture}
            seed={copy}
            cancel={() => {
              edit(false);
              if (capture) desk.go("datasets");
              select(undefined);
              desk.remember();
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
                if (capture) desk.jump("datasets", record.id);
                else desk.remember(record.id);
              }
            }}
          />
        ) : selection && !active ? (
          <MissingRecord
            kind="Dataset"
            action="Show available datasets"
            reset={() => {
              select(undefined);
              desk.remember();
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
                <button
                  onClick={() =>
                    desk.jump("experiments", "dataset-" + active.id)
                  }
                >
                  <ArrowUpRight />
                  Test this dataset
                </button>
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
                      active.cases.map(csvCase),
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
                  {c.excludes && <small>Must exclude “{c.excludes}”</small>}
                  {c.source_run && (
                    <button onClick={() => desk.jump("traces", c.source_run!)}>
                      Source trace #{c.source_run}
                    </button>
                  )}
                  {c.group && <small>Group · {c.group}</small>}
                  {c.tools?.length ? (
                    <small>Reads · {c.tools.join(", ")}</small>
                  ) : null}
                  {c.max_ms != null && <small>Max {c.max_ms} ms</small>}
                  {c.max_microusd != null && (
                    <small>Max {c.max_microusd} micro USD</small>
                  )}
                  {c.reference && <small>Must cite “{c.reference}”</small>}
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
      </RecordSplit>
    </Frame>
  );
}
export function Editor({
  desk,
  scoring = false,
  captured = false,
  seed,
  cancel,
  busy,
  save,
}: PageProps & {
  seed?: Seed;
  captured?: boolean;
  scoring?: boolean;
  cancel: () => void;
  busy: boolean;
  save: (body: object) => Promise<void>;
}) {
  const [name, rename] = useState(
    seed ? (captured ? seed.name : seed.name.slice(0, 85) + " copy") : "",
  );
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
      {captured && (
        <p className="wb-notice">
          Suggested from the original source and independent checks. Verify and
          edit the labels before saving. Saving a ticket or invoice copies its
          text into this local dataset.
        </p>
      )}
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
            disabled={scoring}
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
      {scoring ? (
        <p>
          Change only the labels and checks. Saving keeps the original answers,
          costs and timings. No new Gemini calls.
        </p>
      ) : (
        <>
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
            key, expected fields, verdict, required and forbidden phrases. For a
            custom assistant, set a required document title. Linked cases need
            their original workspace. Use JSON to preserve exact source text.
          </p>
        </>
      )}
      <div className="wb-row start eval-tabs">
        {rows.map((r, i) => (
          <button key={i} aria-pressed={at === i} onClick={() => select(i)}>
            {i + 1}. {r.name || "New case"}
          </button>
        ))}
        {!scoring && (
          <button disabled={rows.length >= 20} onClick={() => append(blank())}>
            <Plus />
            Add case
          </button>
        )}
      </div>
      <div className="wb-indent">
        <div className="wb-row">
          <b>
            Case {at + 1} of {rows.length}
          </b>
          <div className="wb-row">
            <button
              aria-label="Duplicate case"
              disabled={scoring || rows.length >= 20}
              onClick={() => append({ ...row, name: row.name + " copy" })}
            >
              <Copy />
            </button>
            <button
              aria-label="Remove case"
              disabled={scoring || rows.length === 1}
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
              disabled={scoring || !!row.source_run}
              onChange={(e) => update({ key: e.target.value })}
            >
              <option value="">Select a build</option>
              {row.key?.startsWith("client-") && (
                <option value={row.key}>
                  App build · trace #{row.key.slice(7)}
                </option>
              )}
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
              readOnly={scoring || !!row.source_run}
              onChange={(e) => update({ text: e.target.value })}
            />
          </label>
        )}
        {row.source_run && (
          <div className="wb-row">
            <small>
              Source trace #{row.source_run}{" "}
              {row.policy && " · " + row.policy + " rules"} · Keep this link to
              apply the original app checks.
            </small>
            {!scoring && (
              <button
                onClick={() =>
                  update({
                    source_run: undefined,
                    policy: undefined,
                    ...(row.key?.startsWith("client-") ? { key: "" } : {}),
                  })
                }
              >
                Detach source
              </button>
            )}
          </div>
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
            Forbidden phrase
            <input
              placeholder="Optional, case insensitive"
              maxLength={400}
              value={row.excludes ?? ""}
              onChange={(e) => update({ excludes: e.target.value })}
            />
          </label>
          {task === "assistant" && (
            <label>
              Required document
              <input
                placeholder="Exact title of a cited document"
                maxLength={120}
                value={row.reference ?? ""}
                onChange={(e) => update({ reference: e.target.value })}
              />
            </label>
          )}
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
        <details className="wb-indent">
          <summary>Tool, cost and timing checks</summary>
          <div className="wb-stack">
            <label>
              Related case group
              <input
                value={row.group || ""}
                maxLength={80}
                placeholder="Keep variants in one split"
                onChange={(e) => update({ group: e.target.value })}
              />
            </label>
            <div className="wb-two">
              {(["max_ms", "max_microusd"] as const).map((k) => (
                <label key={k}>
                  {k === "max_ms" ? "Maximum ms" : "Maximum cost in micro USD"}
                  <input
                    type="number"
                    min={0}
                    max={1000000000}
                    value={row[k] ?? ""}
                    onChange={(e) =>
                      update({
                        [k]:
                          e.target.value === "" ? undefined : +e.target.value,
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <small>
              Choose required reads. Missing usage fails an explicit cost limit.
            </small>
            {["knowledge", "orders", "mcp_orders", "builds", "queue"].map(
              (k) => (
                <label key={k} className="wb-check">
                  <input
                    type="checkbox"
                    checked={!!row.tools?.includes(k)}
                    onChange={(e) =>
                      update({
                        tools: e.target.checked
                          ? [...(row.tools || []), k]
                          : row.tools?.filter((t) => t !== k),
                      })
                    }
                  />
                  {k}
                </label>
              ),
            )}
          </div>
        </details>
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
          {scoring ? "Save and rescore" : "Save dataset"}
        </button>
      </div>
    </section>
  );
}
