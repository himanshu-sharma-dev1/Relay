import { useState } from "react";
import { Download, Play, Pause, ChevronDown, FlaskConical } from "lucide-react";
import { saveFile } from "../workbench/shared";
import { summary, duration } from "../observe/metrics";
import { price } from "../projects/types";
import { versionName, type Trial, type Cell } from "./types";
import { resultsCSV } from "./files";
import type { PageProps } from "../operations/shared";
import Optimizer from "./Optimizer";
import Release from "./Release";
import { ClientChanges } from "./ClientTrial";
import { Editor } from "./Datasets";
export default function Scorecard({
  desk,
  run,
  busy,
  resume,
  pause,
  open,
  start,
  rescore,
}: PageProps & {
  run: Trial;
  busy: boolean;
  resume: () => void;
  pause: () => void;
  open: (id: number) => void;
  start: (trial: Trial) => void;
  rescore: (copy: object) => Promise<void>;
}) {
  const [focus, set] = useState(0),
    [failures, filter] = useState(false);
  const [reason, choose] = useState("");
  const reasons = [
    ...new Set(
      run.cells.flatMap((c) =>
        Object.entries(c.tests)
          .filter(([, v]) => !v)
          .map(([k]) => k),
      ),
    ),
  ];
  const [scoring, toggle] = useState(false);
  const n = run.versions.length;
  const todo = run.versions.reduce(
    (s, v, i) =>
      s +
      Array.from({ length: run.cases.length }, (_, j) =>
        i + j * n >= run.done ? 1 + Number(v.judge) : 0,
      ).reduce((a, b) => a + b, 0),
    0,
  );
  return (
    <div className="wb-stack">
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <h3>
            <FlaskConical /> #{run.id} · {run.name}
          </h3>
          <code>
            {run.complete ? "Complete" : busy ? "Running" : "Paused"} ·{" "}
            {run.done} / {run.steps}
          </code>
        </div>
        <div className="eval-progress">
          <i style={{ width: (100 * run.done) / run.steps + "%" }} />
        </div>
        <div className="wb-row">
          <div className="wb-row start">
            <strong>{run.matched} matches</strong>
            {n === 2 && (
              <>
                <span className={run.regressions ? "pj-hold" : "pj-ok"}>
                  {run.regressions} regressions
                </span>
                <span>{run.improvements} improvements</span>
              </>
            )}
          </div>
          <div className="wb-row">
            <button onClick={() => saveFile("relay-experiment-" + run.id, run)}>
              <Download />
              Report JSON
            </button>
            <button disabled={!run.done} onClick={() => resultsCSV(run)}>
              Results CSV
            </button>
          </div>
        </div>
        {run.rescored_from && (
          <p>
            Rescored from #{run.rescored_from} · No new Gemini calls. Cost and
            latency describe the original runs.
          </p>
        )}
        {run.complete && !scoring && (
          <div className="wb-row">
            <small>Test different labels using these responses.</small>
            <button disabled={busy} onClick={() => toggle(true)}>
              Rescore saved answers
            </button>
          </div>
        )}
        {!run.complete && (
          <div className="wb-row">
            <small>
              Up to {todo} more{" "}
              {desk.box?.examples ? "scripted responses" : "Gemini calls"}.
              Leaving this view pauses after the current step.
            </small>
            {busy ? (
              <button onClick={pause}>
                <Pause />
                Pause after step
              </button>
            ) : (
              <button className="primary" onClick={resume}>
                <Play />
                Resume experiment
              </button>
            )}
          </div>
        )}
      </section>
      <ClientChanges desk={desk} run={run} />
      {scoring && (
        <Editor
          desk={desk}
          seed={run}
          busy={busy}
          save={rescore}
          scoring
          cancel={() => toggle(false)}
        />
      )}
      {run.complete && (
        <Optimizer desk={desk} run={run} open={open} start={start} />
      )}
      {run.complete && <Release key={run.id} desk={desk} run={run} />}
      <div className={n === 2 ? "wb-two" : "wb-stack"}>
        {run.versions.map((v, i) => {
          const cells = run.cells.filter((_, j) => j % n === i);
          const stats = summary(cells.flatMap((c) => (c.run ? [c.run] : [])));
          return (
            <section key={v.id} className="wb-card wb-stack">
              <div className="wb-row">
                <code>{i ? "B · Candidate" : "A · Baseline"}</code>
                <small>{versionName(v)}</small>
              </div>
              <h3 className="eval-rate">
                {cells.length
                  ? Math.round(
                      (100 * cells.filter((c) => c.matched).length) /
                        cells.length,
                    ) + "%"
                  : "—"}{" "}
                <small>match</small>
              </h3>
              <div className="wb-row">
                <small>
                  p95 <b>{stats.p95 == null ? "—" : duration(stats.p95)}</b>
                </small>
                <small>
                  Est. <b>{stats.priced ? "$" + stats.cost.toFixed(6) : "—"}</b>
                </small>
                <small>
                  Judge{" "}
                  <b>
                    {stats.judged ? stats.average?.toFixed(1) + " / 5" : "—"}
                  </b>
                </small>
              </div>
              <details>
                <summary>Instructions and tools</summary>
                <p>{v.prompt}</p>
                <code>{v.tools.join(" · ") || "No tools"}</code>
              </details>
            </section>
          );
        })}
      </div>
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <h3>Case results</h3>
          {!!reasons.length && (
            <label>
              Failure type
              <select value={reason} onChange={(e) => choose(e.target.value)}>
                <option value="">All checks</option>
                {reasons.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
          )}
          <label className="wb-check">
            <input
              type="checkbox"
              checked={failures}
              onChange={(e) => filter(e.target.checked)}
            />
            Mismatches only
          </label>
        </div>
        <p>
          A match requires a valid response, the expected verdict, and any field
          or phrase checks. The judge is advisory. A regression is a baseline
          match followed by a candidate miss.
        </p>
        {failures && run.done === run.matched && (
          <p>No mismatches in completed runs.</p>
        )}
        {run.cases.map((c, i) => {
          const cells = run.cells.slice(i * n, (i + 1) * n);
          if (reason && !cells.some((c) => c.tests[reason] === false))
            return null;
          if (failures && cells.every((cell) => cell.matched)) return null;
          return (
            <article className="eval-line" key={i}>
              <button
                className="eval-case"
                aria-expanded={focus === i}
                onClick={() => set(focus === i ? -1 : i)}
              >
                <b>
                  {i + 1}. {c.name}
                </b>
                {run.versions.map((v, j) => (
                  <span
                    key={v.id}
                    className={
                      cells[j] ? (cells[j].matched ? "pj-ok" : "pj-hold") : ""
                    }
                  >
                    {j ? "B" : "A"} ·{" "}
                    {cells[j]
                      ? cells[j].matched
                        ? "Match"
                        : "Miss"
                      : busy && i * n + j === run.done
                        ? "Running"
                        : "Pending"}
                  </span>
                ))}
                <ChevronDown />
              </button>
              {focus === i && (
                <div className="wb-stack eval-detail">
                  <pre>{c.text || "Build " + c.key}</pre>
                  <div className="wb-row start">
                    <b>Expect {c.passed ? "pass" : "hold"}</b>
                    <code>{JSON.stringify(c.expect)}</code>
                    {c.contains && <small>Includes “{c.contains}”</small>}
                    {c.excludes && <small>Excludes “{c.excludes}”</small>}
                    {c.reference && <small>Cites “{c.reference}”</small>}
                  </div>
                  <div className={n === 2 ? "wb-two" : "wb-stack"}>
                    {cells.map((cell, j) => (
                      <Answer desk={desk} cell={cell} key={j} />
                    ))}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}
function Answer({ cell, desk }: { cell: Cell } & PageProps) {
  const r = cell.run;
  if (!r) return <p>Run no longer available in this workspace.</p>;
  return (
    <article className="wb-indent">
      <div className="wb-row">
        <b>
          Run #{r.id} · {r.passed ? "Passed" : "Held"}
        </b>
        <small>
          {duration(r.ms)} · {price(r)}
        </small>
      </div>
      <pre>{JSON.stringify(r.output, null, 2)}</pre>
      <button onClick={() => desk.jump("traces", r.id)}>
        Review trace #{r.id}
      </button>
      {Object.entries(cell.tests).map(([k, v]) => (
        <div key={k} className="wb-row">
          <small>{k}</small>
          <b className={v ? "pj-ok" : "pj-hold"}>{v ? "Match" : "Miss"}</b>
        </div>
      ))}
      {r.trace
        .filter((s) => s.error)
        .map((s) => (
          <p role="alert" key={s.label}>
            {s.error}
          </p>
        ))}
      {r.judge && (
        <small>
          Judge {r.judge.score}/5 · {r.judge.reason}
        </small>
      )}
      <details>
        <summary>Verification and usage</summary>
        <pre>
          {JSON.stringify({ checks: r.checks, trace: r.trace }, null, 2)}
        </pre>
      </details>
    </article>
  );
}
