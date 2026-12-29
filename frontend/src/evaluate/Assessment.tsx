import { useState } from "react";
import { FlaskConical, ArrowUpRight, Download } from "lucide-react";
import { stamp } from "../api";
import { RequestState, useData, type PageProps } from "../operations/shared";
import type { Reviewed, Budget } from "../observe/metrics";
import { saveFile } from "../workbench/shared";
import "./evaluation.css";

type Dimensions = Record<
  string,
  { status: "pass" | "fail" | "unknown"; evidence: string }
>;
type RecordCard = {
  id: number;
  mode: string;
  created: string;
  status: string;
  model: string;
  version: number;
  dimensions: Dimensions;
  target: object;
  usage: { input?: number; output?: number; usd?: number; ms: number };
  scores: {
    choice?: string;
    winner?: number;
    grounding?: number;
    relevance?: number;
    completeness?: number;
    reason?: string;
    unsupported?: string[];
    references?: string[];
  };
};
type Data = {
  budget: Budget;
  target: Record<string, unknown>;
  dimensions: Dimensions;
  history: RecordCard[];
  capture: boolean;
  models: string[];
  peers: { id: number; created: string }[];
};
type Inspection = {
  signature: string;
  data: object;
  rubric: string;
  budget: Budget;
};
type Props = PageProps & { run: Reviewed };

export default function Assessment({ desk, run }: Props) {
  const [open, toggle] = useState(false);
  return (
    <section className="wb-card wb-stack">
      <div className="wb-row">
        <h3>
          <FlaskConical />
          Quality review
        </h3>
        <button aria-expanded={open} onClick={() => toggle(!open)}>
          {open ? "Close scorecard" : "Evaluate this trace"}
        </button>
      </div>
      {open ? (
        <Panel desk={desk} run={run} />
      ) : (
        <small>
          Check the evidence, save a scorecard or request an advisory judge.
        </small>
      )}
    </section>
  );
}

function Matrix({ data }: { data: Dimensions }) {
  return (
    <div className="eval-dimensions">
      {Object.entries(data).map(([name, item]) => (
        <div key={name}>
          <b>{name}</b>
          <span
            className={
              item.status === "pass"
                ? "pj-ok"
                : item.status === "fail"
                  ? "pj-hold"
                  : ""
            }
          >
            {item.status}
          </span>
          <small>{item.evidence}</small>
        </div>
      ))}
    </div>
  );
}

function Panel({ desk, run }: Props) {
  const { data, error, busy, post } = useData<Data>(
    "assessments?run=" + run.id,
    desk,
  );
  const [model, pick] = useState(""),
    [peer, select] = useState(0),
    [preview, inspect] = useState<Inspection>();
  if (!data)
    return (
      <RequestState
        error={error}
        retry={() => desk.load()}
        title="trace assessments"
      />
    );
  const selected =
    model ||
    data.models.find((m) => m.includes("3.5-flash-lite")) ||
    data.models[0];
  const request = { run: run.id, model: selected, other: peer || undefined };
  const judged = data.history.find(
    (x) => x.mode === "judge" && x.status === "complete",
  );
  const human = run.review?.rating;
  const modelGood =
    judged &&
    Math.min(
      judged.scores.grounding!,
      judged.scores.relevance!,
      judged.scores.completeness!,
    ) >= 4;
  return (
    <>
      <Matrix data={data.dimensions} />
      {Object.keys(data.target).length > 0 && (
        <div className="wb-two">
          {[data.target, run.output].map((v, i) => (
            <div key={i}>
              <b>{i ? "Observed" : "Expected"}</b>
              <pre>{JSON.stringify(v, null, 2)}</pre>
            </div>
          ))}
        </div>
      )}
      <div className="wb-row start">
        <button
          disabled={busy}
          onClick={() => post({ op: "save", run: run.id })}
        >
          Save rules snapshot
        </button>
        {data.capture ? (
          <button onClick={() => desk.jump("datasets", "trace-" + run.id)}>
            Create labeled case <ArrowUpRight />
          </button>
        ) : (
          <small>The original input was unavailable or not retained.</small>
        )}
      </div>
      {human && judged && (
        <p className="wb-notice">
          Human and judge{" "}
          {(human === "good") === modelGood ? "agree" : "disagree"} · agreement
          uses a score of 4 or higher on every dimension as helpful.
        </p>
      )}
      {(data.capture || run.evidence) && (
        <div className="wb-indent wb-stack">
          <b>Judge a saved response</b>
          <div className="wb-two">
            <label>
              Assessment model
              <select
                value={selected}
                onChange={(e) => {
                  pick(e.target.value);
                  inspect(undefined);
                }}
              >
                {data.models.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label>
              Evaluation mode
              <select
                value={peer}
                onChange={(e) => {
                  select(+e.target.value);
                  inspect(undefined);
                }}
              >
                <option value="0">Grounding, relevance and completeness</option>
                {data.peers.map((p) => (
                  <option value={p.id} key={p.id}>
                    Blind pair with #{p.id} · {stamp(p.created)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <small>
            {desk.box?.examples
              ? "Practice uses a scripted judgment."
              : selected === run.model
                ? "Same model as the original generation."
                : "Another Gemini model in the same family."}{" "}
            {peer
              ? "Answer order is randomized. Ties and insufficient evidence are allowed."
              : "Scores are advisory and cannot change a business check."}{" "}
            {Math.max(0, data.budget.limit - data.budget.used)} daily calls
            remaining.
          </small>
          <button
            disabled={busy}
            onClick={async () =>
              inspect(
                await post<Inspection>({ ...request, op: "preview" }, false),
              )
            }
          >
            Inspect judge input
          </button>
          {preview && (
            <>
              <p>{preview.rubric}</p>
              <pre>{JSON.stringify(preview.data, null, 2)}</pre>
              <button
                disabled={busy || preview.budget.used >= preview.budget.limit}
                className="primary"
                onClick={async () => {
                  if (
                    await post({
                      ...request,
                      op: "judge",
                      signature: preview.signature,
                    })
                  )
                    inspect(undefined);
                }}
              >
                {desk.box?.examples
                  ? "Run example judgment"
                  : "Request one Gemini judgment"}
              </button>
            </>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {!!data.history.length && (
        <h3>Saved assessments · {data.history.length}</h3>
      )}
      {data.history.map((r) => (
        <article className="wb-indent" key={r.id}>
          <div className="wb-row">
            <b>
              #{r.id} · {r.mode} v{r.version} · {r.status}
            </b>
            <button
              aria-label={"Download assessment " + r.id}
              onClick={() => saveFile("assessment-" + r.id, r)}
            >
              <Download />
            </button>
          </div>
          <small>
            {stamp(r.created)}{" "}
            {r.model &&
              ` · ${r.model} · ${r.usage.input ?? "—"} in / ${r.usage.output ?? "—"} out · ${r.usage.ms} ms · ${r.usage.usd == null ? "unpriced" : "$" + r.usage.usd.toFixed(7)}`}
          </small>
          {r.scores.grounding != null && (
            <p>
              Grounding {r.scores.grounding}/5 · Relevance {r.scores.relevance}
              /5 · Completeness {r.scores.completeness}/5
            </p>
          )}
          {r.scores.choice && (
            <p>
              {r.scores.winner
                ? "Preferred trace #" + r.scores.winner
                : r.scores.choice}
            </p>
          )}
          {r.scores.reason && <p>{r.scores.reason}</p>}
          {r.scores.unsupported?.map((text, i) => (
            <p key={i} className="pj-hold">
              Unsupported · {text}
            </p>
          ))}
          {r.scores.references?.map((ref) => (
            <code key={ref}>{ref}</code>
          ))}
          <details>
            <summary>Show captured checks</summary>
            <Matrix data={r.dimensions} />
          </details>
        </article>
      ))}
    </>
  );
}
