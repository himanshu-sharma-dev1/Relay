import { useState } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  FileDown,
  ChevronDown,
  ArrowUpRight,
} from "lucide-react";
import { stamp } from "../api";
import { useData, type PageProps } from "../operations/shared";
import { saveFile } from "../workbench/shared";
import { duration } from "../observe/metrics";
import { versionName, type Trial } from "./types";

type Props = PageProps & { run: Trial };
type Verdict = {
  passed: boolean;
  cases: number;
  matches: number;
  regression_rows: number[];
  p95_ms: number;
  estimate_usd: number | null;
  reasons: string[];
};
type Undo = {
  release: number;
  signature: string;
  previous: number | null;
  activating: number;
  deactivating: number;
};
type Receipt = {
  rolled_back?: string | null;
  id: number;
  name: string;
  experiment: number;
  target: number;
  previous: number | null;
  created: string;
  verdict: Verdict;
};
type Decision = {
  name: string;
  target: number;
  model: string;
  tested_models: string[];
  current: number | null;
  deactivating: number;
  activating: number;
  verdict: Verdict;
  signature: string;
};
const reasons: Record<string, string> = {
  final_review_required:
    "An optimizer candidate requires a passing, approved final comparison.",
  regression: "Baseline passed and candidate missed",
  match_rate: "Below the required match rate",
  latency: "p95 is above the limit",
  cost_unknown: "Missing usage or price",
  cost: "Estimated spend is above the limit",
  model_error: "A model stage failed",
};
export default function Release({ desk, run }: Props) {
  const [open, toggle] = useState(false);
  return (
    <section className="wb-card wb-stack eval-release">
      <div className="wb-row">
        <h3>
          <ShieldCheck />
          Release check
        </h3>
        <button aria-expanded={open} onClick={() => toggle(!open)}>
          {open ? "Hide limits" : "Review limits"}
          <ChevronDown />
        </button>
      </div>
      {open ? (
        <Controls desk={desk} run={run} />
      ) : (
        <p>
          Check {versionName(run.versions.at(-1)!)} against quality, latency and
          cost limits. Uses saved results only.
        </p>
      )}
    </section>
  );
}
function Controls({ desk, run }: Props) {
  const { data, post, error, busy } = useData<{ history: Receipt[] }>(
    "releases",
    desk,
  );
  const [undo, reviewUndo] = useState<Undo>();
  const [result, show] = useState<Decision>(),
    [done, record] = useState<Receipt>();
  const [rate, quality] = useState("100"),
    [latency, speed] = useState("12000"),
    [usd, ceiling] = useState("0.01");
  const limits = {
    min_match: Number(rate) / 100,
    max_p95_ms: latency.length ? Number(latency) : null,
    max_usd: usd.length ? Number(usd) : null,
  };
  const send = { experiment: run.id, limits };
  const verdict = result?.verdict;
  const target = run.versions.at(-1)!;
  const drift =
    result &&
    (result.tested_models.length !== 1 ||
      result.tested_models[0] !== result.model);
  const history = data?.history.filter((h) => h.experiment === run.id);
  async function check() {
    show(undefined);
    show(await post<Decision>({ ...send, op: "check" }, false));
  }
  async function publish() {
    if (
      !result ||
      !window.confirm(
        "Publish " +
          versionName(target) +
          " in this workspace? It will replace the current publication. Keys for other versions stop working and unrevoked keys for this one become active.",
      )
    )
      return;
    const receipt = await post<Receipt>({
      ...send,
      op: "publish",
      signature: result.signature,
    });
    if (receipt) {
      record(receipt);
      show(undefined);
    }
  }
  return (
    <>
      <p>
        Apply limits to {versionName(target)} across {run.cases.length} cases.
        Regressions and model errors always block this action. Clear a time or
        spend limit to skip that check.
      </p>
      <form
        className="release-limits"
        onSubmit={(e) => {
          e.preventDefault();
          void check();
        }}
      >
        <label>
          Min. matches (%)
          <input
            disabled={busy}
            required
            type="number"
            min={0}
            max={100}
            step="any"
            value={rate}
            onChange={(e) => {
              show(undefined);
              quality(e.target.value);
            }}
          />
        </label>
        <label>
          Max p95 (ms)
          <input
            disabled={busy}
            type="number"
            min={0}
            step="any"
            value={latency}
            placeholder="Optional"
            onChange={(e) => {
              show(undefined);
              speed(e.target.value);
            }}
          />
        </label>
        <label>
          Max spend (USD)
          <input
            disabled={busy}
            type="number"
            min={0}
            step="any"
            value={usd}
            placeholder="Optional"
            onChange={(e) => {
              show(undefined);
              ceiling(e.target.value);
            }}
          />
        </label>
        <button disabled={busy} type="submit">
          Check release
        </button>
      </form>
      {error && <div role="alert">{error}</div>}
      {done && (
        <div className="wb-notice" role="status">
          Published {done.name} · v{done.target} from experiment #
          {done.experiment}.
        </div>
      )}
      {result && verdict && (
        <div className="wb-indent" aria-live="polite">
          <div className="wb-row">
            <strong className={verdict.passed ? "pj-ok" : "pj-hold"}>
              {verdict.passed ? <ShieldCheck /> : <ShieldAlert />}
              {verdict.passed ? "Passed limits" : "Release blocked"}
            </strong>
            <code>
              {verdict.matches}/{verdict.cases} matched · p95{" "}
              {duration(verdict.p95_ms)} ·{" "}
              {verdict.estimate_usd == null
                ? "Unpriced"
                : "$" + verdict.estimate_usd}
            </code>
          </div>
          {verdict.reasons.map((r) => (
            <b key={r}>
              {reasons[r] || r}
              {r === "regression"
                ? " · Case " + verdict.regression_rows.join(", ")
                : ""}
            </b>
          ))}
          <p>
            Tested on {result.tested_models.join(", ")}.{" "}
            {result.current
              ? "Currently published · v" + result.current
              : "No version published"}
          </p>
          {drift && (
            <p className="pj-hold">
              This version now uses {result.model}. Run a new experiment to
              publish through this check.
            </p>
          )}
          {result.current === result.target ? (
            <b>This version is already published.</b>
          ) : (
            verdict.passed &&
            !drift && (
              <>
                <p>
                  Publishing changes the locally available version.{" "}
                  {result.deactivating} client keys would stop working and{" "}
                  {result.activating} would become active. Revoke unwanted keys
                  first.
                </p>
                <div className="wb-row">
                  <button onClick={() => desk.go("developer")}>
                    Inspect clients <ArrowUpRight />
                  </button>
                  <button className="primary" disabled={busy} onClick={publish}>
                    Publish tested v{result.target}
                  </button>
                </div>
              </>
            )
          )}
        </div>
      )}
      {history?.map((item) => (
        <div key={item.id} className="wb-row">
          <small>
            {stamp(item.created)} · {item.name} ·{" "}
            {item.previous ? "v" + item.previous + " → " : ""}v{item.target}
          </small>
          {item.rolled_back ? (
            <b>Reverted · {stamp(item.rolled_back)}</b>
          ) : undo?.release === item.id ? (
            <div className="wb-indent">
              <p>
                {undo.previous
                  ? "Restore v" + undo.previous
                  : "Unpublish this version"}{" "}
                · {undo.deactivating} keys will stop working and{" "}
                {undo.activating} will become active.
              </p>
              <button disabled={busy} onClick={() => reviewUndo(undefined)}>
                Cancel
              </button>
              <button
                disabled={busy}
                onClick={async () => {
                  if (
                    await post({
                      op: "rollback",
                      release: item.id,
                      signature: undo.signature,
                    })
                  ) {
                    reviewUndo(undefined);
                    show(undefined);
                    record(undefined);
                  }
                }}
              >
                Confirm rollback
              </button>
            </div>
          ) : (
            <button
              disabled={busy}
              onClick={async () =>
                reviewUndo(
                  await post<Undo>(
                    { op: "preview_rollback", release: item.id },
                    false,
                  ),
                )
              }
            >
              Review rollback
            </button>
          )}
          <button onClick={() => saveFile("relay-release-" + item.id, item)}>
            <FileDown />
            Release receipt
          </button>
        </div>
      ))}
    </>
  );
}
