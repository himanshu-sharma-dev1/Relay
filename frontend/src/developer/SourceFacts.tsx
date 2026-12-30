import { CheckCircle2, Sparkles } from "lucide-react";
import { Verdict, type Preview } from "./CheckHistory";

type RecordData = Record<string, string | boolean | number>;
export type Locator = {
  store?: string;
  product?: string;
  variant?: number;
  repo?: string;
};
export type Source = {
  locator: Locator;
  mode: "live" | "recorded";
  revision?: string;
  snapshot: string;
  read_at: string;
  reference: RecordData;
  draft: RecordData;
  ms?: number;
};
export type Proposal = Preview & {
  recorded?: boolean;
  reason: string;
  proposal: RecordData;
  model: string;
  ms: number;
  usage: { input: number | null; output: number | null; usd: number | null };
};
export const pretty = (value: RecordData) => JSON.stringify(value, null, 2);

export function Facts({
  source,
  result,
  draft,
}: {
  source: Source;
  result?: Preview;
  draft: string;
}) {
  const keys = Object.keys(source.reference);
  // Text is parsed for display only after the server validated it and computed the verdict.
  const input = result ? JSON.parse(draft) : {};
  const extra = Object.entries(result?.fields ?? {})
    .filter(([, v]) => v === "extra")
    .map(([k]) => k);
  const fields = [...keys, ...extra];
  return (
    <table className={"src-facts" + (result ? " checked" : "")}>
      <thead>
        <tr>
          <th>Field</th>
          <th>Source</th>
          {result && (
            <>
              <th>Draft</th>
              <th>Result</th>
            </>
          )}
        </tr>
      </thead>
      <tbody>
        {fields.map((field) => {
          const state = result?.fields[field];
          return (
            <tr
              key={field}
              className={state && state !== "match" ? "attention" : ""}
            >
              <th scope="row">{field}</th>
              <td>
                {state === "extra"
                  ? "—"
                  : JSON.stringify(source.reference[field])}
              </td>
              {result && (
                <>
                  <td>
                    {state === "missing" ? "—" : JSON.stringify(input[field])}
                  </td>
                  <td>
                    <Verdict status={state} />
                  </td>
                </>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function Suggestion({
  row,
  adopt,
}: {
  row: Proposal;
  adopt: () => void;
}) {
  const { usage, model, ms, state, reason, proposal } = row;
  return (
    <section className="src-proposal wb-stack" aria-label="Gemini proposal">
      <div className="wb-row">
        <b>
          <Sparkles />{" "}
          {row.recorded ? "Recorded Gemini proposal" : "Gemini proposal"}
        </b>
        <b className={state === "match" ? "pj-ok" : "pj-hold"}>
          {state === "match" ? "Matches source" : "Still on hold"}
        </b>
      </div>
      <p>{reason}</p>
      <pre>{pretty(proposal)}</pre>
      <small>
        {row.recorded && "Original call · "}
        {model} · {Math.round(ms)} ms · {usage.input ?? "—"} in /{" "}
        {usage.output ?? "—"} out
        {usage.usd != null
          ? " · ~$" + usage.usd.toFixed(6)
          : " · Cost unavailable"}
      </small>
      {state === "match" ? (
        <button className="primary" onClick={adopt}>
          <CheckCircle2 /> Use proposal & recheck
        </button>
      ) : (
        <p>
          Some proposed fields still conflict with this source. Edit the draft
          or use the reference.
        </p>
      )}
    </section>
  );
}
