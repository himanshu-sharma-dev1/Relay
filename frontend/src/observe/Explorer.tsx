import RecordSplit from "../workbench/RecordSplit";
import { useState } from "react";
import {
  ArrowUpRight,
  Download,
  RefreshCw,
  ScanSearch,
  Star,
  Check,
} from "lucide-react";
import { stamp } from "../api";
import { useData, type PageProps } from "../operations/shared";
import { Frame, kinds, Tabs, saveFile } from "../workbench/shared";
import { Checks, Output, Trace } from "../projects/Results";
import { asScope, scopedPath } from "../projects/scope";
import { price, outcome } from "../projects/types";
import {
  duration,
  ratings,
  runName,
  type Ledger,
  type Reviewed,
  type Rating,
} from "./metrics";
import OutcomeCosts from "./OutcomeCosts";
import { Analytics, Summary } from "./Analytics";
import TraceLinks from "./TraceLinks";
import { LabHistory } from "./LabHistory";
import Assessment from "../evaluate/Assessment";
import Live from "./Live";
import AppSession from "./AppSession";
import Calibration from "./Calibration";
import "./explorer.css";
const modes = [
  "Timeline",
  "Live apps",
  "Cost & usage",
  "Review queue",
  "Agent lab traces",
] as const;
type Mode = (typeof modes)[number];
const modeTargets: Record<Mode, string> = {
  Timeline: "",
  "Live apps": "live",
  "Cost & usage": "cost",
  "Review queue": "review",
  "Agent lab traces": "lab",
};
const ratingList = Object.entries(ratings);
export default function Explorer({ desk }: PageProps) {
  const key = desk.entry && /^\d+$/.test(desk.entry) ? desk.entry : undefined;
  const task = desk.task;
  const session = desk.entry?.match(
    /^session-((?:request|trace)-\d{1,18})$/,
  )?.[1];
  const { data, post, busy, error, refreshing } = useData<Ledger>(
    scopedPath("traces", task, key),
    desk,
  );
  const [q, query] = useState(""),
    [status, setStatus] = useState(""),
    [mode, tab] = useState<Mode>(
      session || desk.entry?.match(/^(live|app)(-\d+)?$/)
        ? "Live apps"
        : desk.entry?.match(/^lab(-\d+)?$/)
          ? "Agent lab traces"
          : desk.entry === "cost"
            ? "Cost & usage"
            : desk.entry === "review"
              ? "Review queue"
              : "Timeline",
    ),
    [id, set] = useState<number>(Number(desk.entry) || 0),
    [sort, order] = useState("Newest");
  const entries = data?.runs ?? [];
  const runs =
    data?.focused && !entries.some((r) => r.id === data.focused?.id)
      ? [data.focused, ...entries]
      : entries;
  const rows = runs.filter(
    (r) =>
      (!status ||
        status === outcome(r) ||
        status === (r.review?.rating ?? "unreviewed")) &&
      (!q ||
        [
          runName(r),
          r.model,
          "#" + r.id,
          r.source,
          r.prompt,
          r.review?.note,
          ...Object.values(r.output),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase())) &&
      (mode !== "Review queue" ||
        !!status ||
        !r.review ||
        r.review.rating === "flagged"),
  );
  if (sort === "Slowest") rows.sort((a, b) => b.ms - a.ms);
  if (sort === "Costliest")
    rows.sort((a, b) => Number(price(b).slice(1)) - Number(price(a).slice(1)));
  const run = rows.find((r) => r.id === id) ?? rows[0];
  const clear = () => {
    query("");
    setStatus("");
    order("Newest");
    set(0);
  };
  function selectRun(id: number) {
    set(id);
    desk.remember(id);
  }
  function changeScope(value: string) {
    clear();
    desk.selectTask(asScope(value));
    desk.remember(modeTargets[mode]);
  }
  const baseline = rows.slice(0, 42).reverse();
  const [metric, chart] = useState<"Latency" | "Tokens">("Latency");
  const amount = (r: Reviewed) =>
    metric === "Latency"
      ? r.ms
      : r.trace.reduce((v, s) => v + (s.input ?? 0) + (s.output ?? 0), 0);
  const peak = Math.max(1, ...baseline.map(amount));
  return (
    <Frame
      loading={!data}
      retry={() => desk.load()}
      recovery={
        key && (
          <button
            onClick={() => {
              clear();
              desk.selectTask("");
              desk.go("traces");
            }}
          >
            Show available runs
          </button>
        )
      }
      category="Observe / Private workspace"
      title="Trace explorer"
      description={
        mode === "Live apps"
          ? session
            ? "Follow requests, app traces and destination checks for one application session."
            : "Inspect external spans, model usage, retries and linked requests."
          : data
            ? "Showing " +
              runs.length +
              " of " +
              data.total +
              (task ? " " + kinds[task] + " runs and " : " project runs and ") +
              data.investigations.length +
              " workspace investigations."
            : "Loading run history…"
      }
      error={error}
      busy={busy || refreshing}
      tools={
        <>
          <button aria-label="Refresh traces" onClick={() => desk.load()}>
            <RefreshCw />
          </button>
          {mode !== "Agent lab traces" && mode !== "Live apps" && (
            <button
              disabled={!rows.length}
              onClick={() => saveFile("relay-traces", rows)}
            >
              <Download />
              Export {rows.length} runs
            </button>
          )}
        </>
      }
    >
      {data && (
        <div className="wb-stack">
          <div className="wb-row">
            <Tabs
              tabs={modes}
              value={mode}
              onChange={(v) => {
                clear();
                tab(v);
                if (v === "Live apps" && session) desk.jump("traces", "live");
                else desk.remember(modeTargets[v]);
              }}
            />
            <button onClick={() => desk.go("agents")}>
              Run an agent <ArrowUpRight />
            </button>
          </div>
          {mode === "Live apps" ? (
            session ? (
              <AppSession desk={desk} start={session} />
            ) : (
              <Live desk={desk} />
            )
          ) : mode === "Agent lab traces" ? (
            <LabHistory items={data.investigations} desk={desk} />
          ) : (
            <>
              {mode === "Review queue" && (
                <p>
                  Unreviewed and flagged runs appear first. Filter by rating to
                  revisit a decision. Feedback stays local and leaves checks
                  unchanged.
                </p>
              )}
              <div className="ob-filters">
                <input
                  type="search"
                  aria-label="Search traces"
                  placeholder="Search prompt, run, answer or note"
                  value={q}
                  onChange={(e) => query(e.target.value)}
                />
                <select
                  aria-label="Trace task"
                  value={task}
                  onChange={(e) => {
                    changeScope(e.target.value);
                  }}
                >
                  <option value="">All tasks</option>
                  {Object.entries(kinds).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Run status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="">
                    {mode === "Review queue" ? "Needs review" : "All outcomes"}
                  </option>
                  {["Checks passed", "Blocked", "Failed"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                  {ratingList.map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Sort traces"
                  value={sort}
                  onChange={(e) => order(e.target.value)}
                >
                  {["Newest", "Slowest", "Costliest"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                {(q || status || task) && (
                  <button
                    onClick={() => {
                      changeScope("");
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
              <Summary rows={rows} budget={data.budget} />
              {mode === "Cost & usage" ? (
                <>
                  <OutcomeCosts desk={desk} rows={rows} links={data.links} />
                  <Analytics rows={rows} budget={data.budget} />
                  <Calibration desk={desk} />
                </>
              ) : run ? (
                <>
                  <RecordSplit label="runs" active={key} className="ob-layout">
                    <aside className="wb-stack ob-rail">
                      <section className="ob-plot wb-card">
                        <div className="wb-row">
                          <div>
                            <h3>
                              {runName(run)} · #{run.id}
                            </h3>
                            <p>
                              {stamp(run.created)} · {duration(run.ms)} ·{" "}
                              {price(run)} · {outcome(run)}
                            </p>
                          </div>
                          <Tabs
                            tabs={["Latency", "Tokens"] as const}
                            value={metric}
                            onChange={chart}
                          />
                        </div>
                        <div className="ob-bars">
                          {baseline.map((r) => (
                            <button
                              key={r.id}
                              aria-label={"Inspect run " + r.id}
                              aria-pressed={r.id === run.id}
                              title={
                                "#" +
                                r.id +
                                " · " +
                                duration(r.ms) +
                                " · " +
                                price(r)
                              }
                              onClick={() => selectRun(r.id)}
                            >
                              <i
                                className={r.passed ? "passed" : ""}
                                style={{
                                  height:
                                    Math.max(4, (100 * amount(r)) / peak) + "%",
                                }}
                              />
                            </button>
                          ))}
                        </div>
                        <div className="wb-row">
                          <small>
                            {baseline.length} shown · select a bar to inspect
                          </small>
                          <small>
                            Peak{" "}
                            {metric === "Latency"
                              ? duration(peak)
                              : peak === 1
                                ? "—"
                                : peak.toLocaleString() + " reported tokens"}
                          </small>
                        </div>
                      </section>

                      <div className="wb-card wb-list">
                        {rows.map((r) => (
                          <button
                            key={r.id}
                            aria-pressed={r.id === run.id}
                            onClick={() => selectRun(r.id)}
                          >
                            <span>
                              <b>
                                #{r.id} · {runName(r)}
                              </b>
                              <small>
                                {r.source} · {duration(r.ms)}
                              </small>
                              <small>
                                <span
                                  className={r.passed ? "pj-ok" : "pj-hold"}
                                >
                                  {outcome(r)}
                                </span>{" "}
                                ·{" "}
                                {r.review ? ratings[r.review.rating] : price(r)}
                              </small>
                            </span>
                          </button>
                        ))}
                      </div>
                    </aside>
                    <div className="wb-stack">
                      <TraceLinks
                        desk={desk}
                        run={run}
                        links={data.links[run.id]}
                      />
                      {mode === "Review queue" && (
                        <Output desk={desk} run={run} />
                      )}
                      {mode !== "Review queue" && <Trace run={run} />}
                      <Assessment
                        desk={desk}
                        key={"scores-" + run.id}
                        run={run}
                      />
                      <Feedback
                        key={run.id + "-" + run.review?.updated}
                        row={run}
                        busy={busy}
                        onSave={(rating, note) =>
                          post({ op: "review", run: run.id, rating, note })
                        }
                      />
                      <div className="wb-two">
                        {mode !== "Review queue" && (
                          <Output desk={desk} run={run} />
                        )}
                        <Checks run={run} />
                      </div>
                      {mode === "Review queue" && <Trace run={run} />}
                    </div>
                  </RecordSplit>
                </>
              ) : (
                <div className="wb-card wb-empty">
                  <ScanSearch />
                  <h3>
                    {data.total
                      ? "No runs match this view"
                      : "Your first trace starts with a run"}
                  </h3>
                  <p>
                    {data.total
                      ? "Try a different search, outcome or task."
                      : "Run a project or a saved agent to capture a timeline."}
                  </p>
                  <button
                    onClick={() =>
                      desk.go(task === "assistant" ? "agents" : "projects")
                    }
                  >
                    {task === "assistant"
                      ? "Open Agent studio"
                      : "Open AI projects"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Frame>
  );
}
function Feedback({
  row,
  onSave,
  busy,
}: {
  row: Reviewed;
  onSave: (r: Rating, s: string) => void;
  busy: boolean;
}) {
  const [rating, set] = useState<Rating>(row.review?.rating ?? "good"),
    [note, write] = useState(row.review?.note ?? "");
  return (
    <section className="wb-card wb-stack">
      <header className="wb-row">
        <h3>
          <Star /> Human review
        </h3>
        {row.review && (
          <small>
            {ratings[row.review.rating]} · {stamp(row.review.updated)}
          </small>
        )}
      </header>
      <div className="wb-row start">
        {ratingList.map(([k, v]) => (
          <button
            key={k}
            aria-pressed={rating === k}
            onClick={() => set(k as Rating)}
          >
            {rating === k && <Check />}
            {v}
          </button>
        ))}
      </div>
      {rating !== "unreviewed" && (
        <textarea
          aria-label="Review note"
          rows={2}
          placeholder="What should the next version change?"
          maxLength={1200}
          value={note}
          onChange={(e) => write(e.target.value)}
        />
      )}
      <div className="wb-row">
        <p>Feedback never sends or approves a draft.</p>
        <button
          className="primary"
          disabled={busy || (!row.review && rating === "unreviewed")}
          onClick={() => onSave(rating, note)}
        >
          {rating === "unreviewed" ? "Clear review" : "Save review"}
        </button>
      </div>
    </section>
  );
}
