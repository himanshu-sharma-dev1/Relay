import { useState } from "react";
import { ArrowUpRight, GitCompareArrows, WandSparkles } from "lucide-react";
import { api } from "../api";
import { useData, type PageProps } from "../operations/shared";
import type { Budget } from "../observe/metrics";
import { type Run, type State, price } from "../projects/types";
import { Checks, Output } from "../projects/Results";
import type { Revision } from "./shared";

type Sample = {
  label: string;
  run?: number;
  dataset?: number;
  text: string;
  key: string;
  expect?: object;
};
type Library = { inputs: Sample[]; budget: Budget; sources: State["items"] };
type Selection = {
  status: string;
  plan?: string;
  selected: string[];
  steps: {
    event: number;
    tool?: string;
    model: string;
    status: string;
    result?: string;
    usd: number | null;
    ms: number;
  }[];
};

export function Inputs({
  desk,
  agent,
  pick,
  busy,
}: {
  agent: Revision;
  pick: (item: Sample) => void;
  busy: boolean;
} & PageProps) {
  const library = useData<Library>("playground?project=" + agent.project, desk);
  const [row, set] = useState<Sample>();
  const budget = library.data?.budget;
  if (library.error)
    return (
      <p role="alert">
        {library.error}{" "}
        <button onClick={() => desk.load()}>Reload inputs</button>
      </p>
    );
  if (!library.data) return <small>Loading saved inputs…</small>;
  return (
    <>
      <div className="wb-row">
        <small>
          {budget &&
            Math.max(0, budget.limit - budget.used) +
              " daily model calls left"}{" "}
          · 1,000 output tokens max per call
        </small>
        <small>Expected labels stay out of the model input.</small>
      </div>
      {library.data.inputs.length ? (
        <label>
          Reuse a trace, chat or dataset row
          <select
            disabled={busy}
            value=""
            onChange={(e) => {
              const next = library.data?.inputs[+e.target.value];
              if (next) {
                pick(next);
                set(next);
              }
            }}
          >
            <option value="" disabled>
              Copy a saved input…
            </option>
            {library.data.inputs.map((x, i) => (
              <option key={i} value={i}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <small>
          Opt in to saving an input below or add a dataset to reuse questions
          here.
        </small>
      )}
      {row && (
        <details>
          <summary>Original · {row.label}</summary>
          <pre>{row.text || "Build record #" + row.key}</pre>
          {row.expect && <pre>{JSON.stringify(row.expect, null, 2)}</pre>}
          <button onClick={() => pick(row)}>Restore original input</button>
        </details>
      )}
    </>
  );
}

export function Planner({
  examples,
  agent,
  input,
  busy,
  onPlan,
}: {
  examples?: boolean;
  agent: Revision;
  input: object;
  busy: boolean;
  onPlan: (value?: string, partial?: boolean) => void;
}) {
  const [result, stage] = useState<Selection>(),
    [running, set] = useState(false),
    [problem, warn] = useState("");
  async function choose() {
    stage(undefined);
    set(true);
    warn("");
    onPlan();
    try {
      const response = await api<Selection>("tools", {
        op: "choose",
        ...input,
      });
      stage(response);
      if (response.status === "ready") onPlan(response.plan);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      set(false);
    }
  }
  return (
    <details className="wb-indent">
      <summary>Let the agent choose reads · optional</summary>
      <p>
        Send the input and allowed reads to {agent.model}. Up to{" "}
        {Math.min(3, agent.tools.length)} selection calls before generation.
        Each permitted read can be chosen once.
      </p>
      <p>{agent.tools.join(" · ")}</p>
      <div className="wb-row start">
        <button disabled={busy || running} onClick={choose}>
          <WandSparkles />
          {running
            ? "Choosing reads…"
            : examples
              ? "Use example plan"
              : "Choose with Gemini"}
        </button>
        {result && (
          <button
            onClick={() => {
              stage(undefined);
              onPlan();
            }}
          >
            Use configured reads
          </button>
        )}
      </div>
      {problem && <p role="alert">{problem}</p>}
      {result && (
        <>
          <b>Selection · {result.status}</b>
          {result.steps.map((s) => (
            <div key={s.event} className="wb-row">
              <code>
                #{s.event} {s.tool ?? s.status} · {s.result || s.status}
              </code>
              <small>
                {s.ms.toFixed(1)} ms ·{" "}
                {s.usd == null ? "unpriced" : "$" + s.usd.toFixed(7)}
              </small>
            </div>
          ))}
          {result.status === "partial" && (
            <button onClick={() => onPlan(result.plan, true)}>
              Continue with partial evidence
            </button>
          )}
          {!result.plan && (
            <p>The agent stopped. Review the configured tools and retry.</p>
          )}
        </>
      )}
    </details>
  );
}

type PairPreview = {
  signature: string;
  contexts: object[];
  prompt_only: boolean;
  calls: number;
  budget: Budget;
  characters: number[];
};
type Comparison = { runs: Run[]; reused: boolean };
export function PairedRun({
  desk,
  a,
  b,
}: { a: Revision; b: Revision } & PageProps) {
  const agent = a;
  const channel = useData<Library>("playground?project=" + agent.project, desk);
  const state = useData<State>("projects?task=" + agent.project, desk);
  const [text, write] = useState(""),
    [key, pick] = useState(""),
    [remember, keep] = useState(false),
    [reuse, select] = useState<number>();
  const [preview, inspect] = useState<PairPreview>(),
    [answer, show] = useState<Comparison>();
  const request = {
    text: key ? "" : text,
    key,
    remember,
    reuse,
    left: a.id,
    right: b.id,
  };
  function reset() {
    inspect(undefined);
    show(undefined);
  }
  const runs = state.data?.history ?? [];
  const left = runs.filter((r) => r.agent?.id === a.id);
  const pairs = left.flatMap((r) => {
    const right = runs.find((s) => s.agent?.id === b.id && s.group === r.group);
    return right ? [[r, right]] : [];
  });
  return (
    <div className="wb-indent wb-stack">
      <h3>
        <GitCompareArrows />
        Compare on one input
      </h3>
      {pairs.length > 0 && (
        <div className="wb-row start">
          {pairs.slice(0, 4).map(([x, y]) => (
            <button
              key={x.id}
              onClick={() => {
                inspect(undefined);
                show({ runs: [x, y], reused: true });
              }}
            >
              Saved pair #{x.id} / #{y.id}
            </button>
          ))}
        </div>
      )}
      <Inputs
        desk={desk}
        agent={a}
        busy={channel.busy}
        pick={(sample) => {
          reset();
          pick(sample.key);
          write(sample.text);
        }}
      />
      {agent.project !== "assistant" && (
        <label>
          Connected input
          <select
            value={key}
            onChange={(e) => {
              pick(e.target.value);
              reset();
            }}
          >
            <option value="">
              {agent.project === "devops" ? "Select a build" : "Manual text"}
            </option>
            {channel.data?.sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {!key && agent.project !== "devops" && (
        <label>
          Shared input
          <textarea
            rows={3}
            value={text}
            maxLength={6000}
            onChange={(e) => {
              write(e.target.value);
              reset();
            }}
          />
        </label>
      )}
      {!!left.length && (
        <label>
          Baseline
          <select
            value={reuse ?? ""}
            onChange={(e) => {
              select(+e.target.value || undefined);
              reset();
            }}
          >
            <option value="">Run both versions</option>
            {left.map((r) => (
              <option key={r.id} value={r.id}>
                Reuse trace #{r.id} if the input matches
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="wb-check">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => {
            keep(e.target.checked);
            reset();
          }}
        />
        Save these inputs privately for later evaluation
      </label>
      <button
        disabled={channel.busy || (!key && !text.trim())}
        onClick={async () => {
          reset();
          inspect(
            await channel.post<PairPreview>(
              { ...request, op: "preview" },
              false,
            ),
          );
        }}
      >
        Inspect both versions
      </button>
      {preview && (
        <>
          <b>
            {preview.prompt_only
              ? "Prompt only · same context"
              : "Full configuration change"}{" "}
            · up to {preview.calls} calls
          </b>
          <div className="wb-two">
            {preview.contexts.map((context, i) => (
              <details key={i}>
                <summary>
                  {i ? "B" : "A"} · {[a, b][i].model} · {preview.characters[i]}{" "}
                  characters
                </summary>
                <pre>{JSON.stringify(context, null, 2)}</pre>
              </details>
            ))}
          </div>
          <small>
            {[a, b]
              .map((v) =>
                v.judge
                  ? "v" + v.version + " judge · " + v.judge_model
                  : "v" + v.version + " · no judge",
              )
              .join(" / ")}
          </small>
          {state.data?.ready ? (
            <button
              className="primary"
              disabled={
                channel.busy ||
                preview.calls > preview.budget.limit - preview.budget.used
              }
              onClick={async () => {
                const result = await channel.post<Comparison>({
                  ...request,
                  signature: preview.signature,
                  op: "pair",
                });
                if (result) {
                  show(result);
                  inspect(undefined);
                }
              }}
            >
              {desk.box?.examples
                ? "Run scripted comparison"
                : "Run comparison with Gemini"}
            </button>
          ) : (
            <button onClick={() => desk.go("assistant")}>Set up Gemini</button>
          )}
        </>
      )}
      {answer && (
        <div className="wb-two">
          {answer.runs.map((run, i) => (
            <article key={run.id}>
              <b>
                {i ? "B" : "A"} · v{run.agent?.version} · {price(run)} ·{" "}
                {run.ms.toFixed()} ms
              </b>
              <Output desk={desk} run={run} />
              <Checks run={run} />
              <button onClick={() => desk.jump("traces", run.id)}>
                Open trace #{run.id}
                <ArrowUpRight />
              </button>
            </article>
          ))}
        </div>
      )}
      {(channel.error || state.error) && (
        <p role="alert">{channel.error || state.error}</p>
      )}
    </div>
  );
}
