import { CheckCircle2, CircleAlert } from "lucide-react";
import type { Output, Judge, Kind } from "./contract";
import "./evidence.css";
type Props = {
  kind: Kind;
  output: Output;
  checks: Record<string, boolean>;
  judge: Judge;
};
function money(value: Output[string], code: Output[string]) {
  if (typeof value !== "number") return "Unreadable";
  return (
    (typeof code === "string" && /^[A-Z]{3}$/.test(code) ? code : "—") +
    " " +
    (value / 100).toFixed(2)
  );
}
export function Arithmetic({ output: o }: { output: Output }) {
  const { subtotal: a, tax: b, total: c, currency: code } = o;
  const expected =
    typeof a === "number" && typeof b === "number" ? a + b : null;
  const delta =
    expected !== null && typeof c === "number" ? c - expected : null;
  return (
    <div className="example-arithmetic">
      <h4>{o.invoice || "Missing reference"}</h4>
      {(["subtotal", "tax", "total"] as const).map((k) => (
        <div key={k}>
          <span>
            {k === "total"
              ? "Printed total"
              : k === "subtotal"
                ? "Subtotal"
                : "Tax"}
          </span>
          <code>{money(o[k], code)}</code>
        </div>
      ))}
      <div>
        <b>Subtotal + tax</b>
        <code>{money(expected, code)}</code>
      </div>
      <strong data-pass={delta === 0}>
        {delta === null
          ? "Cannot verify the total"
          : delta === 0
            ? "Printed total matches"
            : money(Math.abs(delta), code) +
              (delta > 0 ? " over" : " under") +
              " the expected total"}
      </strong>
    </div>
  );
}
export default function Evidence({ kind, output: o, checks, judge }: Props) {
  const rows = Object.entries(checks).sort(
    (a, b) => Number(a[1]) - Number(b[1]),
  );
  return (
    <div className="example-output">
      {!Object.keys(o).length ? (
        <p>No structured response. Inspect the trace for the failed stage.</p>
      ) : kind === "invoice" ? (
        <Arithmetic output={o} />
      ) : kind === "support" ? (
        <>
          <small>
            {o.team || "Unassigned"} · {o.citation || "No citation"}
          </small>
          <p>{o.answer || "No reply supplied."}</p>
        </>
      ) : (
        <>
          <small>
            {o.job != null
              ? "Job " + o.job + " · step " + (o.step ?? "unknown")
              : "No failed step identified"}{" "}
            · {o.result}
          </small>
          <p>{o.summary}</p>
          {o.next_check && (
            <p>
              <b>Next check</b> {o.next_check}
            </p>
          )}
        </>
      )}
      {rows.length > 0 && (
        <details className="example-checks" open={rows.some(([, v]) => !v)}>
          <summary>
            {rows.filter(([, v]) => v).length} of {rows.length} checks passed
          </summary>
          {rows.map(([name, ok]) => (
            <div key={name} data-pass={ok}>
              {ok ? (
                <CheckCircle2 aria-label="Passed" />
              ) : (
                <CircleAlert aria-label="Failed" />
              )}
              {name}
            </div>
          ))}
        </details>
      )}
      {judge && (
        <details className="example-checks">
          <summary>Judge {judge.score}/5 · advisory</summary>
          <p>{judge.reason}</p>
        </details>
      )}
    </div>
  );
}
