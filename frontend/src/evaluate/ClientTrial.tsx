import { useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  FlaskConical,
  ScanSearch,
  WandSparkles,
  Play,
} from "lucide-react";
import { api, stamp } from "../api";
import { Frame, type Revision } from "../workbench/shared";
import { type PageProps, useData } from "../operations/shared";
import { apps, appUrl, type Kind } from "../examples/contract";
import type { Receipt } from "../operations/ClientReturns";
import Evidence from "../examples/Evidence";
import type { Case, Entry, Trial } from "./types";
import type { Budget } from "../observe/metrics";
import "./trial.css";

type Source = {
  revision: Revision;
  original: Receipt;
  case: Case;
  history: Entry[];
  budget: Budget;
};
type Plan = {
  case: Case;
  context: object;
  signature: string;
  calls: number;
  model: string;
  budget: Budget;
};
const suggestions: Record<Kind, string> = {
  support:
    "Escalate refund requests to Billing without promising a refund. For duplicate charges, ask for an invoice reference and explain the two-business-day review. Route parcel damage to Dispatch and ask for a photo and the order ID within five days. Cite the handbook.",
  devops:
    "Name only the first observed failing job and failed step by number. With missing evidence, return null for both and explain the gap. Suggest one inspection. Do not infer a cause from a status alone.",
  invoice:
    "Copy the printed invoice ID, currency, subtotal, tax and total exactly. Express money in integer minor units. Use null for unreadable fields. Never repair a mismatch in the supplied figures.",
};

export default function ClientTrial({ desk, id }: PageProps & { id: number }) {
  const q = useData<Source>("return-trials?id=" + id, desk);
  const [prompt, write] = useState<string>(),
    [plan, inspect] = useState<Plan>(),
    [problem, warn] = useState(""),
    [running, wait] = useState(false),
    [started, save] = useState<number>();
  const source = q.data,
    revision = source?.revision,
    row = source?.original;
  const input = prompt ?? revision?.prompt ?? "";
  const disabled = q.busy || running;
  function change(s: string) {
    write(s);
    inspect(undefined);
    warn("");
  }
  async function preview() {
    warn("");
    inspect(await q.post<Plan>({ op: "preview", id, prompt: input }, false));
  }
  async function compare() {
    if (!plan || running) return;
    wait(true);
    warn("");
    try {
      const result = await q.post<Trial>(
        { op: "start", id, prompt: input, signature: plan.signature },
        false,
      );
      if (!result) {
        inspect(undefined);
        return;
      }
      save(result.id);
      await api("experiments", {
        op: "advance",
        id: result.id,
        step: result.done,
      });
      desk.jump("experiments", result.id);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Frame
      category="Evaluate / Client comparison"
      title="Compare a prompt fix"
      description="Save one test case and an unpublished revision. Only the candidate will run."
      loading={!source}
      busy={disabled}
      error={!source ? q.error : undefined}
      retry={() => desk.load()}
      tools={
        <button onClick={() => desk.jump("approvals", "return-" + id)}>
          <ArrowLeft />
          Back to return
        </button>
      }
    >
      {row && revision && source && (
        <div className="client-trial">
          <div className="wb-stack">
            <section className="wb-card wb-stack">
              <div className="wb-row">
                <h3>
                  {row.source_id} · v{row.source_version}
                </h3>
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={appUrl(row.kind, row.source_id)}
                >
                  Open {apps[row.kind].short}
                  <ArrowUpRight />
                </a>
              </div>
              <pre>
                {typeof row.source === "string"
                  ? row.source
                  : JSON.stringify(row.source, null, 2)}
              </pre>
              <div className="wb-row">
                <h3>Saved response · v{revision.version}</h3>
                <button onClick={() => desk.jump("traces", row.run)}>
                  Trace #{row.run}
                </button>
              </div>
              <Evidence
                kind={row.kind}
                output={row.result}
                judge={row.judge}
                checks={row.checks}
              />
              <details>
                <summary>Original instructions</summary>
                <p>{revision.prompt}</p>
              </details>
            </section>
            {source.history.length > 0 && (
              <section className="wb-card wb-stack">
                <h3>Previous comparisons</h3>
                {source.history.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => desk.jump("experiments", r.id)}
                  >
                    #{r.id} · {stamp(r.created)} · {r.matched}/{r.steps} matched
                    {!r.complete ? " · paused" : ""}
                    <ArrowUpRight />
                  </button>
                ))}
              </section>
            )}
          </div>
          <section className="wb-card wb-stack trial-editor">
            <div className="wb-row">
              <h3>
                <FlaskConical />
                Candidate instructions
              </h3>
              <button
                disabled={disabled || !!started}
                onClick={() => change(suggestions[row.kind])}
              >
                <WandSparkles />
                Use example fix
              </button>
            </div>
            <small>
              {revision.name} · {revision.model} · {revision.tools.length} read
              tools
            </small>
            <textarea
              aria-label="Candidate instructions"
              rows={7}
              maxLength={1200}
              value={input}
              disabled={disabled || !!started}
              onChange={(e) => change(e.currentTarget.value)}
            />
            <h3>What should happen</h3>
            <div className="trial-checks">
              <b>
                {source.case.passed
                  ? "Pass all application checks"
                  : "Hold this draft"}
              </b>
              {Object.entries(source.case.expect).map(([key, value]) => (
                <div key={key}>
                  {key} <code>{String(value)}</code>
                </div>
              ))}
              {source.case.contains && (
                <div>
                  Must include <code>{source.case.contains}</code>
                </div>
              )}
              {source.case.excludes && (
                <div>
                  Must exclude <code>{source.case.excludes}</code>
                </div>
              )}
            </div>
            <p>
              These labels come from the source and the app rules. The original
              response and approval stay unchanged.
            </p>
            {desk.box?.examples && (
              <small>
                Scripted practice. In the refund challenge, the example fix
                demonstrates the Billing route. Actual Gemini behavior may
                differ.
              </small>
            )}
            {(q.error || problem) && <p role="alert">{q.error || problem}</p>}
            {started ? (
              <button onClick={() => desk.jump("experiments", started)}>
                Open saved experiment #{started}
                <ArrowUpRight />
              </button>
            ) : (
              <>
                {plan && (
                  <div className="wb-stack">
                    <details open>
                      <summary>Inspected model input</summary>
                      <pre>{JSON.stringify(plan.context, null, 2)}</pre>
                    </details>
                    <small>
                      {plan.model} · up to {plan.calls}{" "}
                      {desk.box?.examples ? "scripted calls" : "calls"} ·{" "}
                      {plan.budget.limit - plan.budget.used} left today
                    </small>
                  </div>
                )}
                <div className="wb-row">
                  <button
                    disabled={disabled}
                    onClick={() => change(revision.prompt)}
                  >
                    Restore original
                  </button>
                  {plan ? (
                    <button
                      className="primary"
                      disabled={
                        disabled ||
                        plan.calls > plan.budget.limit - plan.budget.used
                      }
                      onClick={compare}
                    >
                      <Play />
                      Run candidate
                    </button>
                  ) : (
                    <button
                      className="primary"
                      disabled={
                        disabled ||
                        !input.trim() ||
                        input.trim() === revision.prompt.trim()
                      }
                      onClick={preview}
                    >
                      <ScanSearch />
                      Inspect comparison
                    </button>
                  )}
                </div>
                <button
                  disabled={disabled}
                  onClick={() => desk.jump("datasets", "trace-" + row.run)}
                >
                  Edit expectations in Datasets
                  <ArrowUpRight />
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </Frame>
  );
}

export function ClientChanges({ desk, run }: PageProps & { run: Trial }) {
  const [left, right] = run.cells;
  const kind = run.cases[0]?.policy;
  if (!left?.reused || !kind || !left.run) return null;
  const original = left.run,
    candidate = right?.run;
  const keys = [
    ...new Set([
      ...Object.keys(original.checks),
      ...Object.keys(candidate?.checks ?? {}),
    ]),
  ];
  const diff = keys.filter(
    (k) => candidate && original.checks[k] !== candidate.checks[k],
  );
  return (
    <section className="wb-card wb-stack trial-diff">
      <h3>
        {candidate
          ? right.matched
            ? left.matched
              ? "Both versions matched"
              : "The fix matched the test"
            : left.matched
              ? "The new version regressed"
              : "The fix still misses the test"
          : "Original result captured"}
      </h3>
      <p>
        Reused trace #{original.id}. The baseline cost and latency describe the
        earlier run. No draft was returned to the app.
      </p>
      {diff.length > 0 && (
        <div className="wb-row start">
          {diff.map((k) => (
            <span
              className={candidate?.checks[k] ? "pj-ok" : "pj-hold"}
              key={k}
            >
              {k} · {candidate?.checks[k] ? "fixed" : "regressed"}
            </span>
          ))}
        </div>
      )}
      <div className="trial-outputs">
        {[original, candidate].map(
          (r, i) =>
            r && (
              <div className="wb-stack" key={r.id}>
                <div className="wb-row">
                  <b>
                    {i ? "Candidate" : "Original"} · v{r.agent?.version}
                  </b>
                  <button onClick={() => desk.jump("traces", r.id)}>
                    Trace #{r.id}
                    <ArrowUpRight />
                  </button>
                </div>
                <Evidence
                  kind={kind}
                  output={r.output}
                  checks={r.checks}
                  judge={r.judge}
                />
              </div>
            ),
        )}
      </div>
    </section>
  );
}
