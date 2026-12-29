import ResultPane from "../workbench/ResultPane";
import { useState, type CSSProperties } from "react";
import {
  Blocks,
  Activity,
  FlaskConical,
  Send,
  Play,
  Search,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { RequestState, useData, type PageProps } from "../operations/shared";
import { scopedPath } from "./scope";
import { catalog, type State, type Id } from "./types";
import { Runs, Trace, Output, Checks } from "./Results";
import { useExecution, Progress } from "./useExecution";
import { type Profile, Profiles } from "./Profiles";
import "./projects.css";

const phases = [
  ["Build", Blocks],
  ["Observe", Activity],
  ["Evaluate", FlaskConical],
  ["Operate", Send],
] as const;
type Tab = (typeof phases)[number][0];
export default function Projects({ desk }: PageProps) {
  const target = desk.entry?.match(
    /^(support|invoice|devops)-(\d+)-(Observe|Evaluate|Operate)$/,
  );
  const [id, setId] = useState<Id>(
    target
      ? (target[1] as Id)
      : desk.entry === "support" ||
          desk.entry === "invoice" ||
          desk.entry === "devops"
        ? desk.entry
        : desk.task === "invoice" || desk.task === "support"
          ? desk.task
          : "devops",
  );
  const {
    data,
    busy: submitting,
    error,
    post,
  } = useData<State>(
    scopedPath("projects", id, target?.[1] === id ? target?.[2] : undefined),
    desk,
  );
  const stream = useExecution(desk);
  const busy = submitting || stream.busy;

  const [tab, switchTo] = useState<Tab>(target ? (target[3] as Tab) : "Build");
  const [picked, pick] = useState<number | undefined>(
    Number(target?.[2]) || undefined,
  );
  const [key, choose] = useState<string>();
  const [prompt, edit] = useState<string>();
  const [text, write] = useState("");
  const [profile, configure] = useState<Profile>({});
  const [judge, toggle] = useState(true);
  const [inspect, preview] = useState<{ data: object; signature: string }>();
  const [note, say] = useState("");
  const [base, compare] = useState<number>();
  const project = catalog[id];
  const rows = data?.items.filter((i) => i.project === id) ?? [];
  const source =
    key ??
    rows.find((x) =>
      id === "devops" ? x.label.endsWith("· failure") : !x.reviewed,
    )?.id ??
    rows[0]?.id ??
    "";
  const instruction = prompt ?? data?.prompts[id] ?? "";
  const history = data?.history.filter((r) => r.project === id) ?? [];
  const run = history.find((r) => r.id === picked) ?? history[0];
  const previous = history.filter(
    (r) => r.id !== run?.id && r.group === run?.group,
  );
  const other = previous.find((r) => r.id === base) ?? previous[0];
  const ready = source || text.trim();
  const body = { project: id, key: source, text: source ? "" : text };
  function inspectRun(next: Tab, runId = run?.id) {
    switchTo(next);
    requestAnimationFrame(() =>
      document
        .querySelector(".pj-shell nav")
        ?.scrollIntoView({ block: "nearest" }),
    );
    desk.remember(
      next === "Build" || !runId ? id : id + "-" + runId + "-" + next,
    );
  }
  function select(next: Id) {
    setId(next);
    desk.remember(next);
    choose(undefined);
    write("");
    edit(undefined);
    preview(undefined);
    pick(undefined);
    compare(undefined);
    say("");
    switchTo("Build");
  }
  async function execute() {
    if (!inspect) return;
    const result = await stream.invoke({
      ...body,

      signature: inspect.signature,
      ...profile,
      prompt: instruction,
      judge,
    });
    if (result) {
      pick(result.id);
      compare(undefined);
      inspectRun("Observe", result.id);
      say("");
    }
  }
  async function send() {
    if (
      !run ||
      !window.confirm(
        "Return this exact draft to local Fielddesk? Existing results cannot be overwritten.",
      )
    )
      return;
    const result = await post<{ verified: boolean }>({
      op: "return",
      id: run.id,
      confirmed: true,
    });
    if (result?.verified)
      say("Draft returned to Fielddesk and verified by reading it back.");
  }
  const header = (
    <header className="pj-heading">
      <div>
        <small>PRIVATE WORKSPACE / AI PROJECTS</small>
        <h2>Run and verify an AI task</h2>
      </div>
      {data && (
        <div className="inline">
          <span>
            {desk.box?.examples
              ? "Scripted replies"
              : data.ready
                ? profile.model || data.model
                : "Gemini setup required"}
          </span>
          <button
            disabled={busy}
            aria-label="Refresh projects"
            onClick={() => desk.load()}
          >
            <RefreshCw />
          </button>
        </div>
      )}
    </header>
  );
  if (!data)
    return (
      <div className="workspace-page projects">
        <div className="pj-shell">
          {header}
          <RequestState
            title="AI projects"
            error={error}
            retry={() => desk.load()}
          />
          {target && error && (
            <button
              onClick={() => {
                desk.go("projects");
                select(id);
              }}
            >
              Show available project runs
            </button>
          )}
        </div>
      </div>
    );
  return (
    <div
      className="workspace-page projects"
      style={{ "--pj": project.color } as CSSProperties}
    >
      <div className="pj-shell">
        {header}
        <fieldset disabled={busy}>
          <div className="pj-picker">
            {(Object.keys(catalog) as Id[]).map((k) => {
              const p = catalog[k],
                Icon = p.icon;
              return (
                <button
                  key={k}
                  aria-label={p.label}
                  aria-pressed={id === k}
                  onClick={() => select(k)}
                  style={{ "--pj": p.color } as CSSProperties}
                >
                  <Icon />
                  <span>
                    <b>{p.label}</b>
                    <small>{p.hint}</small>
                  </span>
                </button>
              );
            })}
          </div>
          <nav>
            {phases.map(([name, Icon], i) => (
              <button
                key={name}
                aria-pressed={tab === name}
                onClick={() => {
                  inspectRun(name);
                  say("");
                }}
              >
                <Icon />
                {name}
                <small aria-hidden="true">0{i + 1}</small>
              </button>
            ))}
          </nav>
          {error && <p role="alert">{error}</p>}
          {note && (
            <p role="status" className="pj-ok">
              {note}
            </p>
          )}
          {submitting && <p role="status">Waiting for a response…</p>}
          <Progress stream={stream} />
          {tab === "Build" ? (
            <div className="pj-grid">
              <section className="pj-card pj-form">
                <header>
                  <h3>{project.label}</h3>
                  <small>
                    {id === "devops"
                      ? "GitHub Actions"
                      : "Fielddesk / plain text"}
                  </small>
                </header>
                <p>{project.about}</p>
                <label>
                  Input source
                  <select
                    aria-label="Project source"
                    value={source}
                    onChange={(e) => {
                      choose(e.target.value);
                      preview(undefined);
                    }}
                  >
                    {id !== "devops" ? (
                      <option value="">Paste or upload text</option>
                    ) : (
                      !rows.length && (
                        <option value="">No jobs inspected yet</option>
                      )
                    )}
                    {rows.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.label}
                        {i.reviewed ? " · returned" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {id === "devops" ? (
                  <button onClick={() => desk.go("builds")}>
                    Read jobs in Build monitor <ArrowRight />
                  </button>
                ) : (
                  !source && (
                    <>
                      <label>
                        Source text
                        <textarea
                          maxLength={6000}
                          rows={6}
                          value={text}
                          onChange={(e) => {
                            write(e.target.value);
                            preview(undefined);
                          }}
                        />
                      </label>
                      <input
                        type="file"
                        aria-label="Text file"
                        accept=".txt,text/plain"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          if (f.size > 24000) {
                            say("Choose a smaller text file.");
                            return;
                          }
                          const t = await f.text();
                          if (t.length > 6000) {
                            say("Use up to 6,000 characters.");
                            return;
                          }
                          write(t);
                          preview(undefined);
                          say("");
                        }}
                      />
                    </>
                  )
                )}
                <button
                  onClick={async () =>
                    preview(await post({ ...body, op: "inspect" }, false))
                  }
                  disabled={!ready}
                >
                  <Search />
                  Inspect input
                </button>
                <label>
                  Agent instruction
                  <textarea
                    rows={4}
                    maxLength={1200}
                    value={instruction}
                    onChange={(e) => edit(e.target.value)}
                  />
                </label>
                <label className="pj-toggle">
                  <input
                    type="checkbox"
                    checked={judge}
                    onChange={(e) => toggle(e.target.checked)}
                  />
                  {desk.box?.examples
                    ? "Include an example judge score"
                    : "Second Gemini call for evaluation"}
                </label>
                <Profiles
                  models={data?.models}
                  current={profile}
                  change={(values) => configure({ ...profile, ...values })}
                  judge={judge}
                />
                <p>
                  {desk.box?.examples
                    ? "Runs use scripted examples. Model settings show the intended configuration. No input goes to Google."
                    : "Running sends the inspected data, instructions and any matching policy to Google. Use non-sensitive inputs. Prompts, outputs and metrics stay in this profile."}
                </p>
                {!data?.ready ? (
                  <button onClick={() => desk.go("assistant")}>
                    Set up Gemini in Agent lab
                  </button>
                ) : (
                  <button
                    className="primary"
                    disabled={!inspect || !instruction.trim()}
                    onClick={execute}
                  >
                    <Play />
                    {desk.box?.examples ? "Run example" : "Run with Gemini"}
                  </button>
                )}
              </section>
              <div className="pj-stack">
                {inspect && (
                  <ResultPane identity={inspect.signature}>
                    <div className="pj-card">
                      <h3>Inspected input</h3>{" "}
                      {inspect && (
                        <pre>{JSON.stringify(inspect.data, null, 2)}</pre>
                      )}
                      {inspect && source && (
                        <button
                          onClick={() =>
                            desk.jump(
                              "datasets",
                              "capture-" + id + "-" + source,
                            )
                          }
                        >
                          Make test case
                          <ArrowRight />
                        </button>
                      )}
                    </div>
                  </ResultPane>
                )}
                <Runs
                  history={history}
                  select={(r) => {
                    pick(r.id);
                    inspectRun("Observe", r.id);
                  }}
                />
                {run && (
                  <p>
                    Open a saved run to inspect its trace. Build uses the input
                    on this page.
                  </p>
                )}
              </div>
            </div>
          ) : !run ? (
            <section className="pj-card">
              <h3>No runs yet</h3>
              <button onClick={() => inspectRun("Build")}>
                Configure first run
              </button>
            </section>
          ) : (
            <div className="pj-grid">
              <div className="pj-stack">
                {tab === "Observe" && <Trace run={run} />}
                {tab === "Evaluate" && (
                  <>
                    <Checks run={run} />
                    <section className="pj-card">
                      <h3>Compare the same input</h3>
                      {other ? (
                        <>
                          <select
                            aria-label="Baseline run"
                            value={other.id}
                            onChange={(e) => compare(Number(e.target.value))}
                          >
                            {previous.map((r) => (
                              <option value={r.id} key={r.id}>
                                Run #{r.id} · {r.model}
                              </option>
                            ))}
                          </select>
                          <p>
                            Selected #{run.id} vs baseline #{other.id} ·{" "}
                            {Math.round(run.ms - other.ms)} ms difference
                          </p>
                          <p>Baseline instructions · {other.prompt}</p>
                          <p>Selected instructions · {run.prompt}</p>
                          <Output desk={desk} run={other} />
                        </>
                      ) : (
                        <p>
                          Run the same input again with a different instruction
                          to compare results.
                        </p>
                      )}
                      <button
                        onClick={() => {
                          edit(run.prompt);
                          configure({
                            model: run.model,
                            judge_model: run.trace.find(
                              (s) => s.label === "Judge",
                            )?.model,
                            rubric: run.rubric,
                          });
                          toggle(run.trace.some((s) => s.label === "Judge"));
                          choose(
                            id === "devops"
                              ? rows.find((x) =>
                                  x.label.includes(
                                    "#" + run.source.split("#")[1] + " ·",
                                  ),
                                )?.id
                              : (rows.find((r) => r.id === run.source)?.id ??
                                  ""),
                          );
                          write("");
                          preview(undefined);
                          inspectRun("Build");
                        }}
                      >
                        Reuse instructions
                      </button>
                    </section>
                  </>
                )}
                <Output desk={desk} run={run} />
                <button onClick={() => desk.jump("traces", run.id, id)}>
                  Open trace #{run.id}
                  <ArrowRight />
                </button>
                {tab === "Operate" && (
                  <section className="pj-card">
                    <h3>
                      Review run #{run.id} · {run.source}
                    </h3>
                    {id === "devops" ? (
                      <>
                        <p>
                          Review the underlying job evidence before taking
                          action. Relay cannot change this repository.
                        </p>
                        <button onClick={() => desk.go("builds")}>
                          Open Build monitor
                        </button>
                      </>
                    ) : run.source.startsWith("Pipeline #") ? (
                      <p>
                        This result belongs to an agent pipeline. Continue from
                        Pipelines.
                      </p>
                    ) : run.source.startsWith("Client · ") ? (
                      <p>
                        Read the receipt using the requesting client's key. No
                        draft is sent to Fielddesk.
                      </p>
                    ) : run.source === "Manual input" ? (
                      <p>
                        Manual input has no external destination. Export the
                        trace from Observe.
                      </p>
                    ) : (
                      <>
                        <p>
                          Only the local Fielddesk request receives a draft. No
                          customer message or payment is sent.
                        </p>
                        <button
                          onClick={() => desk.jump("fielddesk", run.source)}
                        >
                          View in Fielddesk
                          <ArrowRight />
                        </button>
                        {rows.find((r) => r.id === run.source)?.reviewed ? (
                          <b>
                            Fielddesk already has a result for this request.
                          </b>
                        ) : (
                          <button
                            disabled={!run.passed}
                            className="primary"
                            onClick={send}
                          >
                            Return reviewed draft
                          </button>
                        )}
                      </>
                    )}
                  </section>
                )}
              </div>
              <div className="pj-stack">
                <Runs
                  history={history}
                  run={run}
                  select={(r) => {
                    pick(r.id);
                    inspectRun(tab, r.id);
                    compare(undefined);
                    say("");
                  }}
                />
                {tab !== "Evaluate" && <Checks run={run} />}
              </div>
            </div>
          )}
        </fieldset>
      </div>
    </div>
  );
}
