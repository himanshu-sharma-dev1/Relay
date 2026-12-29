import RecordSplit from "../workbench/RecordSplit";
import { useState, useRef, useEffect } from "react";
import {
  FlaskConical,
  History as Past,
  Plus,
  ScanSearch,
  Play,
  Database,
} from "lucide-react";
import { api, stamp } from "../api";
import { Frame, kinds, type Registry } from "../workbench/shared";
import { useData, type PageProps } from "../operations/shared";
import {
  versionName,
  type Trial,
  type History,
  type Collection,
  type Preview,
} from "./types";
import Scorecard from "./Scorecard";
import ClientTrial from "./ClientTrial";
import "./evaluation.css";

export default function Experiments({ desk }: PageProps) {
  const target = Number(desk.entry?.match(/^return-(\d+)$/)?.[1]);
  return target ? (
    <ClientTrial key={target} desk={desk} id={target} />
  ) : (
    <ExperimentHistory desk={desk} />
  );
}
function ExperimentHistory({ desk }: PageProps) {
  const { data, refreshing, error } = useData<History>("experiments", desk);
  const [run, show] = useState<Trial>(),
    [busy, loading] = useState(false),
    [message, warn] = useState("");
  const stop = useRef(false);
  const opening = useRef<AbortController | undefined>(undefined);
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current || (!desk.entry && !data)) return;
    initialized.current = true;
    const target = desk.entry ? Number(desk.entry) : data?.history[0]?.id;
    if (target && target > 0) void open(target);
  }, [desk.entry, data]);
  useEffect(
    () => () => {
      stop.current = true;
      opening.current?.abort();
    },
    [],
  );
  async function open(id: number) {
    loading(true);
    warn("");
    opening.current?.abort();
    const ctrl = new AbortController();
    opening.current = ctrl;
    show(undefined);
    try {
      const result = await api<Trial>(
        "experiments?id=" + id,
        undefined,
        ctrl.signal,
      );
      if (ctrl.signal.aborted) return;
      show(result);
      desk.remember(result.id);
    } catch (e) {
      if (!ctrl.signal.aborted)
        warn("Could not open the experiment. " + (e as Error).message);
    } finally {
      if (!ctrl.signal.aborted) loading(false);
    }
  }
  async function execute(fresh: Trial | object) {
    stop.current = false;
    loading(true);
    warn("");
    try {
      let result =
        "cells" in fresh
          ? (fresh as Trial)
          : await api<Trial>("experiments", { ...fresh, op: "start" });
      show(result);
      desk.remember(result.id);
      while (!stop.current && !result.complete) {
        result = await api<Trial>("experiments", {
          op: "advance",
          id: result.id,
          step: result.done,
        });
        show(result);
        const issue = result.cells.at(-1)?.run?.trace.find((t) => t.error);
        if (issue) {
          warn(issue.error + " Batch stopped after this case.");
          break;
        }
      }
    } catch (e) {
      warn((e as Error).message);
    } finally {
      loading(false);
      if (!stop.current || document.visibilityState === "visible")
        await desk.load();
    }
  }
  return (
    <Frame
      loading={!data}
      retry={() => desk.load()}
      title="Experiments"
      category="Evaluate / Agent comparison"
      description="Compare two versions on the same inputs or measure one against labeled cases."
      error={message || error}
      busy={refreshing || busy}
      tools={
        <>
          <button disabled={busy} onClick={() => desk.go("datasets")}>
            <Database />
            Manage datasets
          </button>
          <button
            disabled={busy}
            className="primary"
            onClick={() => {
              initialized.current = true;
              desk.jump("experiments", "new");
              show(undefined);
              warn("");
            }}
          >
            <Plus />
            New experiment
          </button>
        </>
      }
    >
      <RecordSplit label="experiments" active={desk.entry}>
        <aside className="wb-card wb-list">
          <h3>
            <Past /> History
          </h3>
          {data?.history.map((v) => (
            <button
              disabled={busy}
              key={v.id}
              aria-pressed={v.id === run?.id}
              onClick={() => open(v.id)}
            >
              <span>
                <b>
                  #{v.id} · {v.name}
                </b>
                <small>
                  {v.complete
                    ? v.matched + " / " + v.steps + " matched"
                    : "Paused · " + v.done + " / " + v.steps}
                </small>
                <small>
                  {stamp(v.created)}
                  {v.rescored_from && " · Rescore of #" + v.rescored_from}
                  {v.regressions ? " · " + v.regressions + " regressions" : ""}
                </small>
              </span>
            </button>
          ))}
          {!data?.history.length && (
            <p>
              Each experiment saves its completed runs here. Pick one to reopen
              or resume it.
            </p>
          )}
        </aside>
        {run ? (
          <Scorecard
            key={run.id}
            desk={desk}
            open={open}
            start={execute}
            run={run}
            busy={busy}
            rescore={async (copy) => {
              loading(true);
              try {
                const next = await api<Trial>("experiments", {
                  op: "rescore",
                  id: run.id,
                  copy,
                });
                show(next);
                desk.remember(next.id);
                await desk.load();
              } finally {
                loading(false);
              }
            }}
            resume={() => execute(run)}
            pause={() => {
              stop.current = true;
            }}
          />
        ) : busy ? (
          <p role="status">Opening the scorecard…</p>
        ) : message ? (
          <div className="wb-card wb-empty">
            <h3>Experiment unavailable</h3>
            <button
              onClick={() => {
                warn("");
                desk.jump("experiments", "new");
              }}
            >
              Set up a comparison
            </button>
          </div>
        ) : (
          <Setup desk={desk} active={busy} start={execute} />
        )}
      </RecordSplit>
    </Frame>
  );
}
function Setup({
  desk,
  active,
  start,
}: PageProps & { active: boolean; start: (v: object) => void }) {
  const sets = useData<Collection>("datasets", desk),
    registry = useData<Registry>("registry", desk);
  const { post, busy, error } = useData<History>("experiments", desk);
  const initial = desk.entry?.match(/^dataset-(\d+)(?:-(\d+))?$/);
  const [selected, pick] = useState<number>(Number(initial?.[1]) || 0),
    [left, setLeft] = useState<number | undefined>(
      Number(initial?.[2]) || undefined,
    ),
    [right, setRight] = useState<number>(),
    [preview, inspect] = useState<Preview>();
  const linked = desk.entry?.match(/^pair-(\d+)-(\d+)$/);
  const linkedAgent = registry.data?.agents.find(
    (a) =>
      linked &&
      a.versions.some((v) => v.id === Number(linked[1])) &&
      a.versions.some((v) => v.id === Number(linked[2])),
  );
  const available = sets.data?.datasets.filter(
    (s) => !linkedAgent || s.project === linkedAgent.project,
  );
  const d = available?.find((s) => s.id === selected) ?? available?.[0];
  const choices =
    registry.data?.agents
      .filter((a) => a.project === d?.project)
      .flatMap((a) => a.versions) ?? [];
  const pair = registry.data?.agents.find(
    (a) => a.project === d?.project && a.versions.length > 1,
  )?.versions;
  const baseline =
    left ??
    (linkedAgent && linked
      ? Number(linked[1])
      : (pair?.[1]?.id ?? choices[0]?.id));
  const agent = choices.find((a) => a.id === baseline)?.agent;
  const alternative = choices.find(
    (v) => v.agent === agent && v.id !== baseline,
  );
  const candidate =
    right ??
    (linkedAgent && linked ? Number(linked[2]) : (alternative?.id ?? 0));
  const body = { dataset: d?.id, baseline, candidate: candidate || null };
  if (!sets.data || !registry.data)
    return (
      <p>{sets.error || registry.error || "Reading datasets and agents…"}</p>
    );
  if (!d)
    return (
      <div className="wb-card wb-empty">
        <FlaskConical />
        <h3>Start with known answers</h3>
        <p>
          Create cases for an agent. Choose its versions here to measure
          quality, latency and estimated cost.
        </p>
        <button onClick={() => desk.go("datasets")}>Create a dataset</button>
      </div>
    );
  const remain = preview
    ? Math.max(0, preview.budget.limit - preview.budget.used)
    : 0;
  return (
    <section className="wb-stack">
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <h3>Choose your test</h3>
          <code>
            {d.cases.length} cases · {kinds[d.project]}
          </code>
        </div>
        <label>
          Dataset
          <select
            value={d.id}
            onChange={(e) => {
              pick(Number(e.target.value));
              setLeft(undefined);
              setRight(undefined);
              inspect(undefined);
            }}
          >
            {available?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {kinds[s.project]}
              </option>
            ))}
          </select>
        </label>
        {!!choices.length ? (
          <>
            <div className="wb-two">
              <label>
                A · Baseline
                <select
                  aria-label="Baseline"
                  value={baseline}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setLeft(v);
                    if (v === candidate) setRight(0);
                    inspect(undefined);
                  }}
                >
                  {choices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {versionName(v)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                B · Candidate
                <select
                  aria-label="Candidate"
                  value={candidate}
                  onChange={(e) => {
                    setRight(Number(e.target.value));
                    inspect(undefined);
                  }}
                >
                  <option value="0">Baseline only</option>
                  {choices
                    .filter((v) => v.id !== baseline)
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {versionName(v)}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            {choices.length < 2 && (
              <p>Add another version in Agent studio for an A/B comparison.</p>
            )}
            <div className="wb-row">
              <small>
                {desk.box?.examples
                  ? "Inspect the cases before the scripted run."
                  : "Inspect the cases before sending anything to Gemini."}
              </small>
              <button
                disabled={busy || active}
                onClick={async () =>
                  inspect(
                    await post<Preview>({ op: "preview", ...body }, false),
                  )
                }
              >
                <ScanSearch />
                Inspect matrix
              </button>
            </div>
          </>
        ) : (
          <div className="wb-indent">
            <p>
              Save an agent with the {kinds[d.project]} task to evaluate these
              cases.
            </p>
            <button
              onClick={() =>
                desk.jump("agents", "create-" + d.project + "-" + d.id)
              }
            >
              Create matching agent
            </button>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
      {preview && (
        <section className="wb-card wb-stack">
          <div className="wb-row">
            <h3>Review inputs</h3>
            <code>
              {preview.contexts.length}{" "}
              {preview.contexts.length === 1 ? "run" : "runs"} · up to{" "}
              {preview.calls} {preview.calls === 1 ? "call" : "calls"}
            </code>
          </div>
          <p>
            These contexts and instructions go to Google. Judge calls include
            the generated answer. No drafts will be delivered.
          </p>
          {preview.versions.map((v) => (
            <details key={v.id}>
              <summary>
                {versionName(v)} ·{" "}
                {v.judge ? "Generation + judge" : "Generation only"}
              </summary>
              <p>{v.prompt}</p>
            </details>
          ))}
          {d.cases.map((c, i) => (
            <details key={i}>
              <summary>
                {i + 1}. {c.name}
              </summary>
              {preview.versions.map((v, j) => (
                <div key={v.id}>
                  <small>{versionName(v)}</small>
                  <pre>
                    {JSON.stringify(
                      preview.contexts[i * preview.versions.length + j],
                      null,
                      2,
                    )}
                  </pre>
                </div>
              ))}
            </details>
          ))}
          {preview.calls > remain && (
            <p role="alert">
              This batch exceeds the daily call allowance. Choose fewer cases or
              one version.
            </p>
          )}
          <div className="wb-row">
            <small>{remain} calls left today</small>
            <button
              disabled={busy || active || preview.calls > remain}
              className="primary"
              onClick={() => start({ ...body, signature: preview.signature })}
            >
              <Play />
              Run experiment
            </button>
          </div>
        </section>
      )}
    </section>
  );
}
