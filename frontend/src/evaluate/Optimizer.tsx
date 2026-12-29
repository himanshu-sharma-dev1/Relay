import { useState } from "react";
import { ArrowUpRight, WandSparkles } from "lucide-react";
import { stamp } from "../api";
import { words } from "../workbench/Compare";
import { RequestState, useData, type PageProps } from "../operations/shared";
import type { Budget } from "../observe/metrics";
import type { Trial, Preview } from "./types";

type Stage = "validation" | "holdout";
type Result = {
  id: number;
  complete: boolean;
  passed?: boolean;
  done?: number;
  improvements?: number;
  regressions?: number;
  matches?: number;
  cases?: number;
  p95_ms?: number;
  cost_per_match?: number;
  reasons?: string[];
};
type Candidate = {
  id: number;
  revision: number;
  position: number;
  version: number;
  validation?: Result;
  holdout?: Result;
  declined: string;
};
type Batch = {
  id: number;
  model: string;
  usage: { input?: number; output?: number; usd?: number };
  created: string;
  proposals: { prompt: string; effect: string }[];
  candidates: Candidate[];
  ranking: number[];
  validation: string;
  holdout: string;
};
type Library = {
  batches: Batch[];
  failed: number;
  excluded: number;
  sets: { id: number; name: string }[];
};
type ProposalPreview = {
  model: string;
  signature: string;
  budget: Budget;
  data: object;
  validation: number;
  holdout: number;
};
type Props = PageProps & {
  run: Trial;
  open: (id: number) => void;
  start: (run: Trial) => void;
};
export default function Optimizer(props: Props) {
  const [visible, toggle] = useState(false);
  const { run, open } = props;
  if (run.optimization)
    return (
      <div className="wb-card wb-row">
        <b>
          {run.optimization.stage === "validation"
            ? "Validation"
            : "Final held-out"}{" "}
          comparison
        </b>
        <button onClick={() => open(run.optimization!.source)}>
          Return to proposals <ArrowUpRight />
        </button>
      </div>
    );
  return (
    <section className="wb-card wb-stack">
      <div className="wb-row">
        <h3>
          <WandSparkles />
          Prompt optimizer
        </h3>
        <button aria-expanded={visible} onClick={() => toggle(!visible)}>
          {visible ? "Close proposals" : "Improve instructions"}
        </button>
      </div>
      {visible ? (
        <Proposals {...props} />
      ) : (
        <p>
          Use missed or flagged cases to draft a change, validate it and run one
          final comparison.
        </p>
      )}
    </section>
  );
}

function Proposals({ desk, run, open, start }: Props) {
  const { data, post, error, busy } = useData<Library>(
    "optimizer?source=" + run.id,
    desk,
  );
  const [validation, choose] = useState(0),
    [holdout, reserve] = useState(0);
  const [preview, inspect] = useState<ProposalPreview>(),
    [manual, edit] = useState(""),
    [effect, note] = useState("");
  const [trial, check] = useState<{
    candidate: number;
    stage: Stage;
    preview: Preview;
  }>();
  const [reason, explain] = useState<Record<number, string>>({});
  const base = run.versions.at(-1)!;
  if (!data)
    return (
      <RequestState
        title="training failures"
        error={error}
        retry={() => desk.load()}
      />
    );
  const setup = { source: run.id, validation, holdout };
  const plan = (stage: Stage, id: number) => ({ stage, candidate: id });
  const pickSet = (label: string, value: number, set: (v: number) => void) => (
    <label>
      {label}
      <select
        aria-label={label}
        disabled={busy}
        value={value}
        onChange={(e) => {
          set(+e.target.value);
          inspect(undefined);
        }}
      >
        <option value={0}>Choose dataset…</option>
        {data.sets.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} · #{s.id}
          </option>
        ))}
      </select>
    </label>
  );
  const offer = async (op: string) => {
    if (
      await post({
        ...setup,
        op,
        signature: preview?.signature,
        prompt: manual,
        effect,
      })
    ) {
      inspect(undefined);
      edit("");
      note("");
    }
  };
  const begin = async (candidate: number, stage: Stage) => {
    const p = await post<Preview>(
      { ...plan(stage, candidate), op: "inspect_trial" },
      false,
    );
    check(p ? { candidate, stage, preview: p } : undefined);
  };
  return (
    <>
      <b>
        Training · {run.name} · {base.name} v{base.version}
      </b>
      <small>
        {data.failed} missed or flagged inputs · {data.excluded} provider
        failures or missing runs excluded. Only the first six unique misses are
        sent.
      </small>
      {data.failed === 0 ? (
        <p>
          Open a comparison with missed labels or flag an answer in Trace
          explorer to review it here.
        </p>
      ) : (
        <>
          <div className="wb-two">
            {pickSet("Validation dataset", validation, choose)}
            {pickSet("Final held-out dataset", holdout, reserve)}
          </div>
          <p>
            Keep related examples in one split. Only one candidate in a batch
            can use the final dataset. Keep that dataset unused until selection.
          </p>
          <div className="wb-row start">
            <button
              disabled={
                !holdout || !validation || validation === holdout || busy
              }
              onClick={async () =>
                inspect(
                  await post<ProposalPreview>(
                    { ...setup, op: "preview" },
                    false,
                  ),
                )
              }
            >
              Inspect training failures
            </button>
            <button onClick={() => desk.go("datasets")}>
              Manage evaluation sets
            </button>
          </div>
          {preview && (
            <div className="wb-indent wb-stack">
              <b>Review the proposal input</b>
              <pre>{JSON.stringify(preview.data, null, 2)}</pre>
              <small>
                {preview.validation} validation cases · {preview.holdout} final
                cases · {preview.budget.limit - preview.budget.used} model calls
                left
              </small>
              <button
                disabled={busy || preview.budget.used >= preview.budget.limit}
                onClick={() => offer("generate")}
              >
                Draft with {preview.model} · 1 call
              </button>
              <details>
                <summary>Write a candidate without a model</summary>
                <label>
                  Replacement instructions
                  <textarea
                    maxLength={1200}
                    rows={4}
                    value={manual}
                    onChange={(e) => edit(e.target.value)}
                  />
                </label>
                <button onClick={() => edit(base.prompt)}>
                  Copy current instructions
                </button>
                <label>
                  Expected improvement
                  <input
                    maxLength={240}
                    value={effect}
                    onChange={(e) => note(e.target.value)}
                  />
                </label>
                <button
                  disabled={busy || !effect.trim() || !manual.trim()}
                  onClick={() => offer("manual")}
                >
                  Add manual proposal
                </button>
              </details>
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {data.batches.map((batch) => {
        const locked = batch.candidates.some((c) => c.holdout);
        return (
          <div className="wb-stack wb-indent" key={batch.id}>
            <div className="wb-row">
              <b>Proposal batch #{batch.id}</b>
              <small>
                {stamp(batch.created)} · {batch.model || "Human draft"}{" "}
                {batch.usage.usd != null && "· $" + batch.usage.usd.toFixed(7)}
              </small>
            </div>
            <p>
              Validation · {batch.validation} / Final · {batch.holdout}
            </p>
            {batch.ranking.length > 0 && (
              <small>
                Qualified by fixes, cost per match and p95 ·{" "}
                {batch.ranking
                  .map(
                    (id) =>
                      "v" + batch.candidates.find((c) => c.id === id)?.version,
                  )
                  .join(" → ")}
              </small>
            )}
            {batch.proposals.map((item, i) => {
              const candidate = batch.candidates.find((c) => c.position === i);
              const diff = words(base.prompt, item.prompt);
              return (
                <div key={i} className="wb-stack">
                  <b>
                    {i + 1}. {item.effect}
                  </b>
                  <div className="wb-two">
                    {diff.map((v, j) => (
                      <article key={j}>
                        <small>
                          {j ? "Proposed instructions" : "Training baseline"}
                        </small>
                        <p className="prompt-render">{v}</p>
                      </article>
                    ))}
                  </div>
                  {!candidate ? (
                    <button
                      disabled={locked || busy}
                      onClick={() =>
                        post({ op: "save", batch: batch.id, position: i })
                      }
                    >
                      Save proposal {i + 1} as a version
                    </button>
                  ) : (
                    <>
                      <div className="wb-row">
                        <button
                          onClick={() =>
                            desk.jump(
                              "agents",
                              "revision-" + candidate.revision,
                            )
                          }
                        >
                          Review v{candidate.version} in Agent studio
                        </button>
                        {candidate.declined && (
                          <b>Declined · {candidate.declined}</b>
                        )}
                      </div>
                      {(["validation", "holdout"] as const).map((stage) => {
                        const result = candidate[stage],
                          label = stage === "holdout" ? "final" : "validation";
                        if (!result)
                          return !candidate.declined &&
                            !locked &&
                            (stage === "validation" ||
                              candidate.validation?.passed) ? (
                            <button
                              key={stage}
                              disabled={busy}
                              onClick={() => begin(candidate.id, stage)}
                            >
                              Inspect {label} comparison
                            </button>
                          ) : null;
                        return (
                          <div className="wb-row" key={stage}>
                            <b>
                              {result.complete
                                ? (result.passed ? "Passed" : "Blocked") +
                                  " · " +
                                  result.matches +
                                  " / " +
                                  result.cases
                                : "Paused · " + result.done + " runs"}
                            </b>
                            {result.complete && (
                              <small>
                                {result.improvements} fixed ·{" "}
                                {result.regressions} regressions · p95{" "}
                                {result.p95_ms} ms ·{" "}
                                {result.cost_per_match == null
                                  ? "unpriced"
                                  : "$" +
                                    result.cost_per_match.toFixed(7) +
                                    " / match"}
                              </small>
                            )}
                            <button onClick={() => open(result.id)}>
                              Open {label} #{result.id}
                            </button>
                          </div>
                        );
                      })}
                      {trial?.candidate === candidate.id && (
                        <div className="wb-stack">
                          <small>
                            {trial.preview.versions
                              .map((v) => v.model)
                              .join(" / ")}{" "}
                            · up to {trial.preview.calls} calls ·{" "}
                            {trial.preview.budget.limit -
                              trial.preview.budget.used}{" "}
                            left
                          </small>
                          <details>
                            <summary>Inspect both inputs per case</summary>
                            <pre>
                              {JSON.stringify(trial.preview.contexts, null, 2)}
                            </pre>
                          </details>
                          <button
                            className="primary"
                            disabled={
                              busy ||
                              trial.preview.calls >
                                trial.preview.budget.limit -
                                  trial.preview.budget.used
                            }
                            onClick={async () => {
                              const row = await post<Trial>(
                                {
                                  ...plan(trial.stage, candidate.id),
                                  op: "start_trial",
                                  signature: trial.preview.signature,
                                },
                                false,
                              );
                              if (row) start(row);
                            }}
                          >
                            Run{" "}
                            {trial.stage === "validation"
                              ? "validation"
                              : "final"}{" "}
                            comparison
                          </button>
                        </div>
                      )}
                      {!candidate.declined && (
                        <details>
                          <summary>Decline this candidate</summary>
                          <input
                            aria-label="Reason for declining"
                            maxLength={280}
                            value={reason[candidate.id] || ""}
                            onChange={(e) =>
                              explain({
                                ...reason,
                                [candidate.id]: e.target.value,
                              })
                            }
                          />
                          <button
                            disabled={busy || !reason[candidate.id]?.trim()}
                            onClick={() =>
                              post({
                                op: "decline",
                                candidate: candidate.id,
                                reason: reason[candidate.id],
                              })
                            }
                          >
                            Record decision
                          </button>
                        </details>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </>
  );
}
