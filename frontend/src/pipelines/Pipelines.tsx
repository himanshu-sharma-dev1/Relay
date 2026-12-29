import RecordSplit from "../workbench/RecordSplit";
import { useEffect, useRef, useState } from "react";
import {
  Plus,
  Workflow,
  ScanSearch,
  Play,
  Download,
  Check,
  X,
  Copy,
  LoaderCircle,
  History,
  ShieldCheck,
} from "lucide-react";
import { api, stamp } from "../api";
import { useData, type PageProps } from "../operations/shared";
import { Frame, Tabs, saveFile, type Registry } from "../workbench/shared";
import { Checks, Output, Trace } from "../projects/Results";
import { summary } from "../observe/metrics";
import Builder, { Route } from "./Builder";
import {
  calls,
  label,
  states,
  type Pipeline,
  type Preview,
  type Session,
  type Library,
  type Rule,
} from "./types";
import { MissingRecord } from "../workbench/shared";
import "./pipelines.css";
export default function Pipelines({ desk }: PageProps) {
  const { data, refreshing, error, post, busy } = useData<Library>(
    "pipelines",
    desk,
  );
  const registry = useData<Registry>("registry", desk);
  const [mode, tab] = useState<"Library" | "Run history">("Library");
  const [editing, edit] = useState(false),
    [copy, seed] = useState<Pipeline>(),
    [id, choose] = useState<number | undefined>(
      () => Number(desk.entry?.match(/^plan-(\d+)$/)?.[1]) || undefined,
    );
  const [current, show] = useState<Session>(),
    [working, wait] = useState(false),
    [message, warn] = useState("");
  const active = useRef(true);
  const opening = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    if (Number(desk.entry) > 0) {
      tab("Run history");
      void open(Number(desk.entry));
    }
  }, [desk.entry]);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      opening.current?.abort();
    };
  }, []);
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || desk.entry || !desk.box?.examples || !data) return;
    resumed.current = true;
    const checkpoint =
      data.history.find((r) => r.state === "review") ?? data.history[0];
    if (checkpoint && !current && !editing) {
      tab("Run history");
      void open(checkpoint.id);
    }
  }, [data, desk.entry, desk.box?.examples]);
  const versions = registry.data?.agents.flatMap((a) => a.versions) ?? [];
  const pipeline = id
    ? data?.pipelines.find((p) => p.id === id)
    : data?.pipelines[0];
  const locked = working || busy;
  function compose(p?: Pipeline) {
    seed(p);
    edit(true);
    tab("Library");
    warn("");
  }
  async function save(name: string, steps: Rule[]) {
    const p = await post<Pipeline>({ op: "save", name, steps });
    if (p) {
      edit(false);
      choose(p.id);
      desk.remember("plan-" + p.id);
    }
  }
  async function open(rid: number) {
    warn("");
    wait(true);
    opening.current?.abort();
    const ctrl = new AbortController();
    opening.current = ctrl;
    show(undefined);
    try {
      const result = await api<Session>(
        "pipelines?id=" + rid,
        undefined,
        ctrl.signal,
      );
      if (ctrl.signal.aborted) return;
      show(result);
      desk.remember(result.id);
    } catch (e) {
      if (!ctrl.signal.aborted)
        warn("Could not open this pipeline run. " + (e as Error).message);
    } finally {
      if (!ctrl.signal.aborted) wait(false);
    }
  }
  async function run(op: string, config: object, all: boolean) {
    warn("");
    wait(true);
    try {
      let result = await api<Session>("pipelines", { op, ...config });
      tab("Run history");
      desk.remember(result.id);
      show(result);
      while (all && active.current && result.state === "ready") {
        result = await api<Session>("pipelines", {
          op: "advance",
          id: result.id,
          version: result.version,
        });
        show(result);
      }
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
      if (active.current) await desk.load();
    }
  }
  return (
    <Frame
      loading={!data || !registry.data}
      retry={() => desk.load()}
      category="Build / Agent orchestration"
      title="Pipelines"
      description="Connect saved agents, check each handoff and add human decisions."
      error={message || error || registry.error}
      busy={refreshing || locked}
      tools={
        <button
          disabled={editing || locked}
          className="primary"
          onClick={() => compose()}
        >
          <Plus />
          New pipeline
        </button>
      }
    >
      <div className="wb-stack">
        <div className="wb-row">
          {!editing && !locked ? (
            <Tabs
              tabs={["Library", "Run history"] as const}
              value={mode}
              onChange={(v) => {
                tab(v);
                warn("");
                if (v === "Run history") {
                  if (current) desk.remember(current.id);
                  else if (data?.history.length) void open(data.history[0].id);
                } else
                  desk.remember(pipeline ? "plan-" + pipeline.id : undefined);
              }}
            />
          ) : (
            <b>{editing ? "Editing draft" : "Working…"}</b>
          )}
          <small>
            {data?.pipelines.length ?? 0} pipelines ·{" "}
            {data?.history.filter((r) => r.state === "review").length ?? 0}{" "}
            waiting for review
          </small>
        </div>
        <RecordSplit label="pipelines" active={desk.entry}>
          <aside className="wb-card wb-list">
            {mode === "Library" ? (
              <>
                <h3>Saved pipelines</h3>
                {data?.pipelines.map((p) => (
                  <button
                    key={p.id}
                    disabled={locked || editing}
                    onClick={() => {
                      choose(p.id);
                      desk.remember("plan-" + p.id);
                    }}
                    aria-pressed={!editing && p.id === pipeline?.id}
                  >
                    <Workflow />
                    <span>
                      <b>{p.name}</b>
                      <small>
                        {p.steps.length} steps · {calls(p.steps)} max calls
                      </small>
                    </span>
                  </button>
                ))}
                {!data?.pipelines.length && (
                  <p>
                    Each pipeline keeps the agent versions you selected, even if
                    a newer version is published.
                  </p>
                )}
              </>
            ) : (
              <>
                <h3>
                  <History />
                  Recent runs
                </h3>
                {data?.history.map((r) => (
                  <button
                    key={r.id}
                    aria-pressed={r.id === current?.id}
                    disabled={locked}
                    onClick={() => open(r.id)}
                  >
                    <span>
                      <b>
                        #{r.id} · {r.name}
                      </b>
                      <small>
                        {states[r.state]} · {r.done} / {r.total}
                      </small>
                      <small>{stamp(r.created)}</small>
                    </span>
                  </button>
                ))}
                {!data?.history.length && (
                  <p>Run a pipeline from the library to see its history.</p>
                )}
              </>
            )}
          </aside>
          {mode === "Run history" ? (
            current ? (
              <Timeline
                desk={desk}
                value={current}
                busy={locked}
                act={(op, all = false) =>
                  run(op, { id: current.id, version: current.version }, all)
                }
              />
            ) : (
              <section className="wb-card wb-empty">
                <History />
                <h3>
                  {working
                    ? "Opening pipeline run…"
                    : data?.history.length
                      ? "Select a saved run"
                      : "Run a pipeline from the library"}
                </h3>
                {!working && (
                  <button
                    onClick={() => {
                      tab("Library");
                      warn("");
                      desk.remember();
                    }}
                  >
                    Back to library
                  </button>
                )}
              </section>
            )
          ) : editing && versions.some((v) => v.project === "assistant") ? (
            <Builder
              versions={versions}
              seed={copy}
              busy={locked}
              save={save}
              cancel={() => edit(false)}
            />
          ) : !editing && id && !pipeline ? (
            <MissingRecord
              kind="Pipeline"
              action="Show available pipelines"
              reset={() => {
                choose(undefined);
                desk.remember();
              }}
            />
          ) : !editing && pipeline ? (
            <Starter
              desk={desk}
              key={pipeline.id}
              p={pipeline}
              copy={() => compose(pipeline)}
              busy={locked}
              start={(payload, all) => run("start", payload, all)}
            />
          ) : (
            <section className="wb-card wb-empty">
              <Workflow />
              <h3>Turn two prompts into a workflow</h3>
              <p>
                For example, ask one assistant to draft a reply, pause for
                review, then have a second assistant check it against a
                handbook.
              </p>
              {versions.some((v) => v.project === "assistant") ? (
                <button onClick={() => compose()}>Build a pipeline</button>
              ) : (
                <button onClick={() => desk.go("agents")}>
                  Save a custom assistant
                </button>
              )}
              {editing && <button onClick={() => edit(false)}>Cancel</button>}
            </section>
          )}
        </RecordSplit>
      </div>
    </Frame>
  );
}
function Starter({
  desk,
  p,
  start,
  busy,
  copy,
}: PageProps & {
  p: Pipeline;
  start: (v: object, all: boolean) => void;
  busy: boolean;
  copy: () => void;
}) {
  const [text, write] = useState(""),
    [preview, set] = useState<Preview>();
  const { post, busy: loading, error } = useData<Library>("pipelines", desk);
  const body = { pipeline: p.id, text };
  const remaining = preview ? preview.budget.limit - preview.budget.used : 0;
  return (
    <div className="wb-stack">
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <h3>{p.name}</h3>
          <button onClick={copy}>
            <Copy />
            Edit a copy
          </button>
        </div>
        <Route steps={p.steps} />
        {p.steps.map((s, i) => (
          <div className="wb-row" key={i}>
            <b>
              {i + 1}. {label(s)}
            </b>
            <small>
              {s.gate ? s.gate + " = " + s.equals : "All checks"} ·{" "}
              {s.review ? "Manual review" : "Continue on pass"}
            </small>
          </div>
        ))}
        <label>
          Pipeline input
          <textarea
            rows={4}
            value={text}
            maxLength={6000}
            placeholder="Enter one ticket, invoice or question"
            onChange={(e) => {
              write(e.target.value);
              set(undefined);
            }}
          />
        </label>
        <button
          disabled={busy || loading || !text.trim()}
          onClick={async () =>
            set(await post<Preview>({ op: "inspect", ...body }, false))
          }
        >
          <ScanSearch />
          Inspect pipeline
        </button>
        {error && <p role="alert">{error}</p>}
      </section>
      {preview && (
        <section className="wb-card wb-stack">
          <h3>Before you run</h3>
          <p>
            Relay saves the input locally for resuming.{" "}
            {desk.box?.examples
              ? "Each step uses a scripted reply."
              : "Each step sends its context and instructions to Google."}{" "}
            Later steps also receive the previous checked output. Run one step
            at a time to inspect each answer before continuing.
          </p>
          {preview.versions.map((v, i) => (
            <details key={i}>
              <summary>
                {i + 1}. {v.name} · v{v.version} ·{" "}
                {v.model || "Workspace model"}
              </summary>
              <p>{v.prompt}</p>
              <pre>{JSON.stringify(preview.contexts[i], null, 2)}</pre>
            </details>
          ))}
          <div className="wb-row">
            <small>
              Up to {preview.calls} calls · {remaining} left today
            </small>
            <button
              disabled={busy}
              onClick={() =>
                start({ ...body, signature: preview.signature }, false)
              }
            >
              Prepare step-by-step
            </button>
            <button
              disabled={busy || preview.calls > remaining}
              className="primary"
              onClick={() =>
                start({ ...body, signature: preview.signature }, true)
              }
            >
              <Play />
              Run pipeline
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
function Timeline({
  desk,
  value: r,
  busy,
  act,
}: PageProps & {
  value: Session;
  busy: boolean;
  act: (op: string, all?: boolean) => void;
}) {
  const stats = summary(r.runs);
  const last = r.steps[r.done - 1];
  return (
    <div className="wb-stack">
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <h3>
            #{r.id} · {r.name}
          </h3>
          <code>
            {states[r.state]} · {r.done} / {r.total}
          </code>
        </div>
        <Route steps={r.steps} done={r.done} />
        <div className="wb-row">
          <small>
            {stats.calls} model stages ·{" "}
            {stats.priced
              ? "Est. $" + stats.cost.toFixed(7)
              : "No price available"}{" "}
            · {stats.priced} priced runs
          </small>
          <button
            disabled={busy}
            onClick={() => saveFile("relay-pipeline-" + r.id, r)}
          >
            <Download />
            Export run
          </button>
        </div>
        <details>
          <summary>Original input and decision log</summary>
          <pre>{r.text}</pre>
          {r.events.map((e, i) => (
            <p key={i}>
              {stamp(e.at)} · Step {e.step} · {e.action} · {states[e.state]}
            </p>
          ))}
        </details>
        {r.state === "review" && (
          <p className="wb-notice">
            Review step {r.done} below. Approval{" "}
            {r.done === r.total
              ? "finishes this run."
              : "unlocks the next agent."}
          </p>
        )}
        {r.state === "blocked" && (
          <p role="alert">
            The last step failed verification. No further agent was called.
          </p>
        )}
        {r.state === "condition" && (
          <p role="alert">
            Stopped because {last.gate} did not equal “{last.equals}”.
          </p>
        )}
        {r.state === "complete" && (
          <p>
            <ShieldCheck /> All required checks and reviews passed. Results are
            stored locally.
          </p>
        )}
        {r.state === "ready" &&
          (busy ? (
            <p>
              <LoaderCircle className="spin" /> Running {r.steps[r.done]?.agent}
              …
            </p>
          ) : (
            <div className="wb-row">
              <button onClick={() => act("cancel")}>Cancel run</button>
              <button onClick={() => act("advance")}>Run next step</button>
              <button className="primary" onClick={() => act("advance", true)}>
                <Play />
                Continue pipeline
              </button>
            </div>
          ))}
      </section>
      {r.runs
        .slice()
        .reverse()
        .map((answer, i) => (
          <div key={answer.id} className="wb-stack">
            <b>
              Step {r.done - i} · {label(r.steps[r.done - i - 1])}
            </b>
            <Output desk={desk} run={answer} />
            {i === 0 && r.state === "review" && (
              <div className="wb-card wb-row">
                <p>Allow this output to proceed?</p>
                <div className="wb-row">
                  <button disabled={busy} onClick={() => act("reject")}>
                    <X />
                    Reject
                  </button>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => act("approve")}
                  >
                    <Check />
                    Approve step
                  </button>
                </div>
              </div>
            )}
            <details className="wb-card">
              <summary>Checks and timing · #{answer.id}</summary>
              <div className="wb-stack">
                <Checks run={answer} />
                <Trace run={answer} />
              </div>
            </details>
          </div>
        ))}
    </div>
  );
}
