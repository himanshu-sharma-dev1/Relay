import { useEffect, useState } from "react";
import { Check, CircleAlert, History } from "lucide-react";
import { api } from "../api";
import "./capture-review.css";

type Capture = {
  name: string;
  model: string;
  source: { text?: string };
  output: Record<string, string | number | null>;
  judge: { score: number; reason: string } | null;
  trace: {
    label: string;
    input: number | null;
    output: number | null;
    error: string | null;
  }[];
  checks: Record<string, boolean>;
  passed: boolean;
  matches_recording: boolean;
  reads: number | null;
  replays: number | null;
};

function Answer({ output }: { output: Capture["output"] }) {
  const { subtotal, tax, total, currency, reply, summary, next_check } = output;
  if (
    currency === "USD" &&
    typeof subtotal === "number" &&
    typeof tax === "number" &&
    typeof total === "number"
  ) {
    const usd = (amount: number) =>
      (amount / 100).toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
      });
    const gap = total - subtotal - tax;
    return (
      <div className="capture-answer">
        <div>
          Extracted total <strong>{usd(total)}</strong>
        </div>
        <div>
          Subtotal + tax <strong>{usd(subtotal + tax)}</strong>
        </div>
        <div className={gap ? "capture-warn" : ""}>
          Difference<strong>{usd(gap)}</strong>
        </div>
      </div>
    );
  }
  if (typeof reply === "string")
    return (
      <div className="capture-answer">
        {reply}
        <div>
          Route · {output.category} / Citation · {output.citation}
        </div>
      </div>
    );
  if (typeof summary === "string")
    return (
      <div className="capture-answer">
        {summary}
        <div>{next_check}</div>
      </div>
    );
  return null;
}

function Evidence({ result }: { result: Capture }) {
  const outage = result.trace.find((s) => s.label === "Judge")?.error;
  return (
    <div className="capture-grid" aria-label="Rechecked result" role="region">
      <div>
        <h3>Original input</h3>
        <pre>{result.source.text ?? JSON.stringify(result.source)}</pre>
        <h3>Saved output</h3>
        <Answer output={result.output} />
        <details>
          <summary>View JSON output</summary>
          <pre>{JSON.stringify(result.output, null, 2)}</pre>
        </details>
        {result.reads !== null && (
          <p>
            Receipt reads · {result.reads}{" "}
            {result.replays !== null && <> · Replays · {result.replays}</>}
          </p>
        )}
        {result.trace
          .filter((s) => s.input !== null || s.output !== null)
          .map((s) => (
            <p key={s.label}>
              {s.label} tokens · {s.input ?? "unknown"} in /{" "}
              {s.output ?? "unknown"} out
            </p>
          ))}
      </div>
      <div>
        <h3>Recorded judge</h3>
        {result.judge ? (
          <p>
            <strong>{result.judge.score}/5</strong> · {result.judge.reason}
          </p>
        ) : (
          <p className="capture-warn">
            Unavailable{outage?.includes("503") && " · HTTP 503"}. No score was
            recorded.
          </p>
        )}
        <h3>Rules checked now</h3>
        {Object.entries(result.checks).map(([name, passes]) => (
          <div
            key={name}
            className={"capture-rule" + (passes ? "" : " capture-warn")}
          >
            {passes ? <Check size={16} /> : <CircleAlert size={16} />}
            {name}
            <strong>{passes ? "Pass" : "Fail"}</strong>
          </div>
        ))}
        <p className={result.matches_recording ? "" : "capture-warn"}>
          {result.matches_recording
            ? "Matches the recorded checks."
            : "The current rules differ from the recording."}
        </p>
      </div>
    </div>
  );
}

export function CaptureReview({ lesson }: { lesson: string }) {
  const [results, setResults] = useState<Capture[]>([]);
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api<{ results: Capture[] }>(
      "examples/evidence/" + lesson,
      undefined,
      controller.signal,
    )
      .then(({ results: runs }) => {
        if (controller.signal.aborted) return;
        if (!runs?.length) throw new Error();
        setIndex(lesson === "connect" ? 0 : runs.length - 1);
        setResults(runs);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [lesson, attempt]);
  if (failed)
    return (
      <p role="alert">
        Could not read the recorded examples.{" "}
        <button
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </button>
      </p>
    );
  if (!results.length) return <p role="status">Checking saved responses…</p>;
  const chosen = results[index];
  const sameAnswer =
    lesson === "connect" &&
    results.length >= 2 &&
    results[0].output.reply === results[1].output.reply;
  return (
    <section className="capture-review" aria-label="Recorded Gemini runs">
      <p>
        <History size={15} /> {chosen.model} · Captured answers, rechecked
        offline. No new model calls.
      </p>
      <div className="capture-picker">
        {results.map((r, i) => (
          <button
            key={r.name}
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
          >
            {r.name}
            <small>
              Judge {r.judge ? r.judge.score + "/5" : "unavailable"} ·{" "}
              {r.passed ? "Rules pass" : "Rules fail"}
            </small>
          </button>
        ))}
      </div>
      {sameAnswer && (
        <p>
          Python and the n8n CLI returned identical replies. Compare the two
          judge scores.
        </p>
      )}
      {lesson === "support" && (
        <p>
          This hosted run used the built-in Support policy. The Practice ticket
          uses the handbook agent.
        </p>
      )}
      <Evidence result={chosen} />
    </section>
  );
}
