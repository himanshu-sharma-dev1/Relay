import { CheckCircle2, CircleAlert, Download, ArrowRight } from "lucide-react";
import { stamp, title } from "../api";
import type { PageProps } from "../operations/shared";
import { total, price, download, outcome, type Run } from "./types";
export function Output({ desk, run }: PageProps & { run: Run }) {
  return (
    <section className="pj-card">
      <header>
        <h3>
          Output · #{run.id} · {run.source}
        </h3>
        <span className={run.passed ? "pj-ok" : "pj-hold"}>{outcome(run)}</span>
      </header>
      {Object.entries(run.output).map(([k, v]) => (
        <div className="pj-field" key={k}>
          <small>{title(k)}</small>
          <strong>{v ?? "—"}</strong>
        </div>
      ))}
      {!Object.keys(run.output).length && (
        <p>{run.trace.find((s) => s.error)?.error || "No valid output."}</p>
      )}
      {run.project === "invoice" && (
        <p>
          Amounts are in minor currency units. Check the original document
          before use.
        </p>
      )}
      {run.references?.map((s) => (
        <details key={s.ref} open={s.ref === run.output.citation}>
          <summary>
            {s.ref} · {s.title}
          </summary>
          <p>{s.text}</p>
          <button onClick={() => desk.jump("knowledge", s.ref)}>
            Open {s.ref} in Knowledge base <ArrowRight />
          </button>
        </details>
      ))}
      {run.policy && (
        <p>
          Policy · {run.policy.id} — {run.policy.text}
        </p>
      )}
      {run.evidence && (
        <details>
          <summary>Normalized build evidence</summary>
          <pre>{JSON.stringify(run.evidence, null, 2)}</pre>
        </details>
      )}
    </section>
  );
}
function Arithmetic({ run }: { run: Run }) {
  const { subtotal, tax, total, currency } = run.output;
  if (
    run.project !== "invoice" ||
    !run.checks["Printed amounts"] ||
    typeof subtotal !== "number" ||
    typeof tax !== "number" ||
    typeof total !== "number"
  )
    return null;
  const money = (v: number) => (v / 100).toFixed(2);
  return (
    <div className="pj-judge">
      <small>Expected total · {currency}</small>
      <b>
        {money(subtotal)} + {money(tax)} = {money(subtotal + tax)}
      </b>
      <p className={subtotal + tax === total ? "pj-ok" : "pj-hold"}>
        Printed total {money(total)} · Difference{" "}
        {money(total - subtotal - tax)}
      </p>
    </div>
  );
}
export function HoldReason({ run }: { run: Run }) {
  const issues = Object.entries(run.checks)
    .filter(([, passed]) => !passed)
    .map(([name]) => name);
  if (run.passed) return null;
  const discrepancy =
    run.project === "invoice" &&
    run.checks["Printed amounts"] &&
    run.checks["Subtotal + tax = total"] === false;
  return (
    <div className="wb-indent wb-stack pj-reason" role="note">
      <b className="pj-hold">
        Run #{run.id} · {issues.length ? "Failed checks" : "Generation failed"}
      </b>
      {discrepancy ? (
        <>
          <Arithmetic run={run} />
          <p>
            The printed amounts don’t add up. Confirm the source with the
            issuer, then copy it into a new request with the corrected amount.
            The original stays on hold.
          </p>
        </>
      ) : (
        <p>
          {issues.length
            ? issues.join(" · ")
            : run.trace.find((s) => s.error)?.error ||
              "There is no checked output to return."}
        </p>
      )}
    </div>
  );
}
export function Checks({ run }: { run: Run }) {
  const judge = run.trace.find((s) => s.label === "Judge");
  return (
    <section className="pj-card">
      <h3>Independent checks · #{run.id}</h3>
      <Arithmetic run={run} />
      {Object.entries(run.checks).map(([key, value]) => (
        <div className="pj-check" key={key}>
          {value ? (
            <CheckCircle2 className="pj-ok" />
          ) : (
            <CircleAlert className="pj-hold" />
          )}
          {key}
        </div>
      ))}
      {!Object.keys(run.checks).length && (
        <p>Generation failed. No checks executed.</p>
      )}
      <div className="pj-judge">
        <small>
          {judge || run.judge
            ? run.simulated
              ? "Scripted judge"
              : "Gemini judge · " + (judge?.model || run.model)
            : "No judge call"}
        </small>
        {run.rubric && <p>{run.rubric}</p>}
        {run.judge ? (
          <>
            <b>{run.judge.score} / 5</b>
            <p>{run.judge.reason}</p>
          </>
        ) : (
          <p>
            {judge?.error ||
              (judge
                ? "No judge assessment for this run."
                : "Only the independent checks apply to this result.")}
          </p>
        )}
      </div>
    </section>
  );
}
export function Trace({ run }: { run: Run }) {
  let elapsed = 0;
  return (
    <section className="pj-card pj-trace">
      <header>
        <h3>
          Run #{run.id} · {run.source}
        </h3>
        <button onClick={() => download(run)}>
          <Download />
          Export trace
        </button>
      </header>
      <p>
        {run.model} · {stamp(run.created)} ·{" "}
        {
          run.trace.filter((s) => ["Generate", "Judge"].includes(s.label))
            .length
        }{" "}
        model stages
      </p>
      <div className="pj-metrics">
        {Object.entries({
          "Run time": run.ms.toFixed(0) + " ms",
          "Tokens in": total(run, "input") ?? "—",
          "Tokens out": total(run, "output") ?? "—",
          "Est. USD": price(run),
        }).map(([label, v]) => (
          <div key={label}>
            <small>{label}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      {run.trace.map((s) => {
        const start = elapsed;
        elapsed += s.ms;
        return (
          <div key={s.label} className="pj-span">
            <span>{s.label}</span>
            <div>
              <i
                style={{
                  left: (100 * start) / Math.max(run.ms, 1) + "%",
                  width: (100 * s.ms) / Math.max(run.ms, 1) + "%",
                }}
              />
            </div>
            <code>{s.ms.toFixed(1)} ms</code>
            {s.input != null && (
              <small>
                {s.input} in · {s.output ?? "—"} out{" "}
                {s.model && " · " + s.model}
              </small>
            )}
            {s.error && <p className="pj-hold">{s.error}</p>}
          </div>
        );
      })}
      <details>
        <summary>Prompt and accounting</summary>
        <p>{run.prompt}</p>
        <p>
          {run.simulated
            ? "Practice timing measures scripted responses. Tokens and cost are examples. No provider was billed."
            : "Latency covers processing through verification and optional review. List-price estimates use standard text rates. Billing, credits and discounts may differ. Missing usage is shown as a dash."}
        </p>
      </details>
    </section>
  );
}
export function Runs({
  history,
  run,
  select,
}: {
  history: Run[];
  run?: Run;
  select: (run: Run) => void;
}) {
  return (
    <section className="pj-card pj-history">
      <h3>Run history · {history.length}</h3>
      <p>From the latest 60 project runs</p>
      {history.map((r) => (
        <button
          key={r.id}
          aria-pressed={run?.id === r.id}
          onClick={() => select(r)}
        >
          <span>
            <b>
              #{r.id} · {r.source}
            </b>
            <small>
              {stamp(r.created)} · {price(r)}
            </small>
          </span>
          <span className={r.passed ? "pj-ok" : "pj-hold"}>{outcome(r)}</span>
          <ArrowRight />
        </button>
      ))}
      {!history.length && <p>Run this project to capture its first trace.</p>}
    </section>
  );
}
