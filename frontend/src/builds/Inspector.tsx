import { saveFile } from "../workbench/shared";
import { useState } from "react";
import {
  ExternalLink,
  ChevronRight,
  SearchCheck,
  CheckCircle2,
  Hourglass,
  Timer,
  GitCompareArrows,
  ArrowDownToLine,
  X,
  LoaderCircle,
  Workflow,
  AlertCircle,
} from "lucide-react";
import { stamp } from "../api";
import {
  type Store,
  type Detail,
  type Job,
  type Attempt,
  key,
  duration,
  state,
  tone,
  runUrl,
  failed,
} from "./data";

function JobLine({ job, scale }: { job: Job; scale: number }) {
  return (
    <details className="job-line" open={failed(job)}>
      <summary>
        <ChevronRight />
        <b>{job.name}</b>
        <span style={{ color: tone(job) }}>{state(job)}</span>
        <code>{duration(job.duration)}</code>
      </summary>
      <div className="job-waterfall">
        {job.steps.map((s, i) => {
          const offset =
            s.started && job.started
              ? Math.max(
                  0,
                  (Date.parse(s.started) - Date.parse(job.started)) / 1000,
                )
              : 0;
          return (
            <div key={i} title={s.name + " · " + state(s)}>
              <span className="step-label">
                <b style={{ color: failed(s) ? tone(s) : undefined }}>
                  {s.name}
                </b>
                <small>
                  {state(s)} · {duration(s.duration)}
                </small>
              </span>
              <div className="track">
                <i
                  style={{
                    backgroundColor: tone(s),
                    left: Math.min(99, (100 * offset) / scale) + "%",
                    width: Math.max(1, (100 * (s.duration || 0)) / scale) + "%",
                  }}
                />
              </div>
            </div>
          );
        })}
        {job.total > job.steps.length && (
          <small>
            First {job.steps.length} of {job.total} steps.
          </small>
        )}
        {!job.steps.length && <small>No step metadata available.</small>}
      </div>
    </details>
  );
}
function Comparison({
  row,
  pinned,
  clear,
}: {
  row: Attempt;
  pinned: Attempt;
  clear: () => void;
}) {
  const diff =
    row.duration === null || pinned.duration === null
      ? null
      : row.duration - pinned.duration;
  return (
    <div className="run-diff">
      <div className="between">
        <b>
          <GitCompareArrows /> Baseline {key(pinned)}
        </b>
        <button aria-label="Clear baseline" className="plain" onClick={clear}>
          <X />
        </button>
      </div>
      {row.id === pinned.id ? (
        <small>Select another run to compare duration and result.</small>
      ) : (
        <>
          {[pinned, row].map((r) => (
            <div className="diff-line" key={r.id}>
              <code>{key(r)}</code>
              <i
                style={{
                  backgroundColor: tone(r),
                  width:
                    Math.max(
                      3,
                      ((r.duration || 0) /
                        Math.max(1, row.duration || 0, pinned.duration || 0)) *
                        100,
                    ) + "%",
                }}
              />
              <small>{state(r)}</small>
            </div>
          ))}
          <small>
            {diff === null
              ? "Waiting on runtime data"
              : diff === 0
                ? "Same duration"
                : duration(Math.abs(diff)) +
                  (diff < 0 ? " faster" : " slower") +
                  " than baseline"}
            {row.workflow !== pinned.workflow ? " · Different workflow" : ""}
          </small>
        </>
      )}
    </div>
  );
}
function Review({ row, store }: { row: Detail; store: Store }) {
  const [next, change] = useState(
    row.review === "new" ? "investigating" : row.review,
  );
  const [note, write] = useState(row.note);
  return (
    <form
      className="build-review"
      onSubmit={async (e) => {
        e.preventDefault();
        await store.perform("review", { state: next, note: note.trim() });
      }}
    >
      <label>
        Local review
        <select
          aria-label="Build review state"
          value={next}
          onChange={(e) => change(e.target.value)}
        >
          <option value="investigating">Investigating</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="resolved">Resolved locally</option>
        </select>
      </label>
      <textarea
        aria-label="Build review note"
        rows={2}
        maxLength={300}
        value={note}
        onChange={(e) => write(e.target.value)}
        placeholder="What should the next engineer check?"
      />
      <div className="between">
        <small>
          {row.reviewer
            ? "Last review by " + row.reviewer
            : "Visible only in this workspace."}
        </small>
        <button
          disabled={
            !!store.busy ||
            !note.trim() ||
            (next === row.review && note === row.note)
          }
        >
          <CheckCircle2 />
          Save review
        </button>
      </div>
    </form>
  );
}

export default function Inspector({
  store,
  write,
  pinned,
  clear,
  sample = false,
}: {
  sample?: boolean;
  store: Store;
  write: boolean;
  pinned?: Attempt;
  clear: () => void;
}) {
  const { current: row, detail, busy, perform, data } = store;
  if (!row || !data?.watch) return null;
  const problem = detail?.jobs.find(failed);
  const cause = problem?.steps.find(failed);
  const run = runUrl(data.watch.repo, row);
  return (
    <aside className="build-detail">
      <header className="between">
        <span>
          <Workflow />
          Attempt {key(row)}
        </span>
        {sample ? (
          <small>Example attempt</small>
        ) : (
          <a href={run} target="_blank" rel="noreferrer">
            Open GitHub <ExternalLink />
          </a>
        )}
      </header>
      <div className="build-context">
        <div className="between">
          <h3>{row.workflow}</h3>
          <b style={{ color: tone(row) }}>{state(row)}</b>
        </div>
        <code>
          {row.branch} · {row.sha.slice(0, 9)} · {row.event}
        </code>
        <div className="inline">
          <span>
            <Timer /> {duration(row.duration)} runtime
          </span>
          <span>
            <Hourglass /> {duration(row.queue)} queue
          </span>
        </div>
      </div>
      {pinned && <Comparison row={row} pinned={pinned} clear={clear} />}
      {problem && (
        <div className="failure-spot">
          <AlertCircle />
          <div>
            <small>First failed {cause ? "step" : "job"}</small>
            <b>
              {problem.name}
              {cause ? " → " + cause.name : ""}
            </b>
            <span>
              {sample
                ? "Practice data contains step outcomes only. No logs are available."
                : "Check the job output on GitHub for the cause."}
            </span>
          </div>
        </div>
      )}
      <div className="build-jobs">
        <div className="between">
          <h4>Job timeline</h4>
          {write && (
            <button disabled={!!busy} onClick={() => perform("inspect")}>
              {busy === "inspect" ? (
                <LoaderCircle className="spin" />
              ) : (
                <ArrowDownToLine />
              )}
              {detail?.inspected ? "Sync jobs" : "Read jobs"}
            </button>
          )}
        </div>
        {!detail ? (
          <p>Loading attempt…</p>
        ) : detail.inspected ? (
          <>
            <small>
              {stamp(detail.inspected)} · {detail.jobs.length} of {detail.total}{" "}
              jobs
            </small>
            {detail.jobs.length !== detail.total ||
            detail.jobs.length > 32 ||
            detail.jobs.some((job) => job.steps.length !== job.total) ? (
              <p>
                Export needs complete evidence for up to 32 jobs and 100 steps
                per job.
              </p>
            ) : (
              <button
                title="Export the attempt number, short commit ID and numbered outcomes. No logs, job names or notes."
                onClick={() =>
                  saveFile(
                    "relay-attempt-" +
                      detail.number +
                      "-" +
                      detail.attempt +
                      ".json",
                    {
                      format: "relay.build/1",
                      number: detail.number,
                      attempt: detail.attempt,
                      sha: detail.sha.slice(0, 12),
                      result: detail.conclusion,
                      jobs: detail.jobs.map((j) => ({
                        result: j.conclusion,
                        steps: j.steps.map((s) => s.conclusion),
                      })),
                    },
                  )
                }
              >
                <ArrowDownToLine />
                Export for DevOps Copilot
              </button>
            )}
            {!detail.jobs.length && (
              <p>
                No jobs were returned for this attempt. A failed step cannot be
                identified.
              </p>
            )}
            {detail.jobs.map((job) => (
              <JobLine
                key={job.id}
                job={job}
                scale={Math.max(job.duration ?? 0, 1)}
              />
            ))}
          </>
        ) : (
          <p>
            <SearchCheck />{" "}
            {write
              ? "Fetch step names and durations from GitHub. Logs stay on GitHub."
              : "This attempt has no saved job breakdown."}
          </p>
        )}
      </div>
      {detail &&
        (write ? (
          <Review key={row.id + "-" + row.version} store={store} row={detail} />
        ) : (
          detail.note && (
            <p>
              {detail.note} · {detail.reviewer}
            </p>
          )
        ))}
    </aside>
  );
}
