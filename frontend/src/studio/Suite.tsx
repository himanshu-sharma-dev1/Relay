import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  Download,
  Save,
  Pencil,
} from "lucide-react";
import { Tag } from "../Identity";
import { title } from "../api";
import { csvDownload } from "../operations/shared";
import { type Pack, type Report, type Saved } from "./model";

type Props = {
  pack: Pack;
  report?: Report;
  select: (idx: number) => void;
  save?: (name: string, overwrite: boolean) => Promise<void>;
  saved?: Saved;
  busy: boolean;
  draft: string;
  rename: (name: string) => void;
};

export default function Suite({
  pack,
  report,
  select,
  save,
  saved,
  busy,
  draft,
  rename,
}: Props) {
  const [failed, filter] = useState(false);
  const download = () => {
    if (report)
      csvDownload("relay-results", [
        ["Case", "Expected", "Actual", "Passed", "Reason"],
        ...report.results.map((r) => [
          r.name,
          r.expected,
          r.actual,
          String(r.passed),
          r.reason,
        ]),
      ]);
  };
  const total = pack.cases.length;
  const bad = report ? total - report.passed : 0;
  return (
    <>
      {save && (
        <div className="toolbar save-suite">
          <input
            aria-label="Suite name"
            placeholder="Name this test suite"
            maxLength={72}
            value={draft}
            onChange={(e) => rename(e.target.value)}
          />
          {saved && (
            <button
              disabled={!draft.trim() || busy}
              onClick={() => save(draft, true)}
            >
              <Save />
              Update v{saved.version}
            </button>
          )}
          <button
            disabled={!draft.trim() || busy || draft.trim() === saved?.name}
            onClick={() => save(draft, false)}
          >
            <Save />
            {saved ? "Save a copy" : "Save suite"}
          </button>
        </div>
      )}
      <section className="panel suite-results">
        <div className="between">
          <div>
            <h3>
              {report
                ? report.passed + " of " + total + " passed"
                : total + " scenarios"}
            </h3>
            <p className="hint">
              {report
                ? report.elapsedMs + " ms · Decision rules only"
                : "Run the suite to compare each decision with its expected outcome."}
            </p>
          </div>
          {report && (
            <button onClick={download}>
              <Download />
              Results CSV
            </button>
          )}
        </div>
        {report && (
          <div className="suite-strip">
            {report.results.map((r, i) => (
              <button
                key={i}
                className={r.passed ? "pass" : "fail"}
                aria-label={"Inspect " + r.name}
                title={title(r.name)}
                onClick={() => select(i)}
              />
            ))}
          </div>
        )}
        {report && bad > 0 && (
          <label className="only-failed">
            <input
              type="checkbox"
              checked={failed}
              onChange={(e) => filter(e.target.checked)}
            />
            Show failures only ({bad})
          </label>
        )}
        <div className="suite-line suite-h">
          <span>Scenario</span>
          <span>Expected</span>
          <span>Actual</span>
          <span>Result</span>
        </div>
        {pack.cases.map((c, i) => {
          const r = report?.results[i];
          if (r?.passed && failed && bad) return null;
          return (
            <button
              className="suite-line"
              key={i}
              onClick={() => select(i)}
              aria-label={"Edit scenario " + (i + 1)}
            >
              <span>
                <b>{title(c.case_id)}</b>
                <small>
                  {c.age_seconds}s · {title(c.attempt)}
                </small>
              </span>
              <span>
                <small>Expected</small>
                <Tag status={c.expected} />
              </span>
              <span>
                <small>Actual</small>
                {r ? <Tag status={r.actual} /> : <code>—</code>}
              </span>
              <span className={r ? (r.passed ? "passed" : "failed") : ""}>
                {r ? (
                  r.passed ? (
                    <>
                      <Check />
                      Pass
                    </>
                  ) : (
                    <>
                      <CircleAlert />
                      Fail
                    </>
                  )
                ) : (
                  <Pencil />
                )}
              </span>
              <ArrowUpRight />
            </button>
          );
        })}
      </section>
    </>
  );
}
