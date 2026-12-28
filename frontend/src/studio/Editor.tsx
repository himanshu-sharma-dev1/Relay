import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  CircleCheck,
  CircleAlert,
  Plus,
  X,
  LoaderCircle,
  RefreshCw,
  Database,
  Timer,
} from "lucide-react";
import { api, labels, title, outcomes, type Status } from "../api";
import { Tag } from "../Identity";
import { invalidCase, type Scenario, type Job, type Preview } from "./model";

function usePreview(item: Scenario) {
  const [data, setData] = useState<{ item: Scenario; preview: Preview }>();
  const [error, fail] = useState("");
  const issue = invalidCase(item);
  useEffect(() => {
    fail("");
    if (issue) return;
    const ctrl = new AbortController();
    const timer = setTimeout(
      () =>
        api<Preview>(
          "studio",
          { operation: "preview", case: item },
          ctrl.signal,
        )
          .then((preview) => {
            if (!ctrl.signal.aborted) setData({ item, preview });
          })
          .catch((err) => {
            if (!ctrl.signal.aborted) fail(err.message);
          }),
      180,
    );
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [item, issue]);
  return {
    data: data?.item === item ? data.preview : undefined,
    error: issue || error,
  };
}

function Destination({
  item,
  change,
}: {
  item: Scenario;
  change: (patch: Partial<Scenario>) => void;
}) {
  const { jobs } = item;
  function update(i: number, field: keyof Job, value: string) {
    change({
      jobs: jobs.map((j, k) => (k === i ? { ...j, [field]: value } : j)),
    });
  }
  function append() {
    let n = 1;
    while (jobs.some((j) => j.job_id === "J-" + n)) n++;
    change({
      jobs: [
        ...jobs,
        {
          job_id: "J-" + n,
          enquiry_id: item.enquiry_id || "E-1",
          branch: item.branch,
          owner: null,
        },
      ],
    });
  }
  return (
    <section className="panel">
      <div className="between">
        <h3>
          <Database />
          Destination
        </h3>
        <button disabled={jobs.length >= 12} onClick={append}>
          <Plus />
          Add job
        </button>
      </div>
      <div className="flag-row">
        {(["fresh", "complete"] as const).map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={item[k]}
              onChange={(e) => change({ [k]: e.target.checked })}
            />
            {title(k)} read
          </label>
        ))}
      </div>
      {jobs.map((j, i) => (
        <div className="studio-job" key={i}>
          {(
            [
              ["job_id", "Job ID"],
              ["enquiry_id", "Enquiry ID"],
              ["branch", "Branch"],
              ["owner", "Owner"],
            ] as const
          ).map(([field, text]) => (
            <label key={field}>
              {text}
              <input
                maxLength={["job_id", "owner"].includes(field) ? 100 : 80}
                placeholder={field === "owner" ? "Unassigned" : ""}
                value={j[field] ?? ""}
                aria-label={"Job " + (i + 1) + " " + text}
                onChange={(e) => update(i, field, e.target.value)}
              />
            </label>
          ))}
          <button
            className="icon plain"
            aria-label={"Remove job " + (i + 1)}
            onClick={() => change({ jobs: jobs.filter((_, k) => i !== k) })}
          >
            <X />
          </button>
        </div>
      ))}
      {!jobs.length && (
        <p className="hint">
          No destination jobs. Move the clock past the deadline to test a
          missing handoff.
        </p>
      )}
    </section>
  );
}
type Props = {
  item: Scenario;
  change: (patch: Partial<Scenario>) => void;
  send?: () => void;
  busy: boolean;
};
export default function Editor({ item, change, send, busy }: Props) {
  const { data, error } = usePreview(item);
  const age = item.age_seconds;
  return (
    <div className="studio-grid">
      <div>
        <section className="panel source-fields">
          <h3>
            <Timer />
            Source and clock
          </h3>
          <div className="studio-pair">
            <label>
              Scenario name
              <input
                value={item.case_id}
                maxLength={64}
                onChange={(e) =>
                  change({ case_id: e.target.value.replaceAll(" ", "-") })
                }
              />
            </label>
            <label>
              Workflow attempt
              <select
                value={item.attempt}
                onChange={(e) => change({ attempt: e.target.value })}
              >
                {["success", "error", "timeout", "submitted", "no_trigger"].map(
                  (a) => (
                    <option value={a} key={a}>
                      {title(a)}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label>
              Source ID
              <input
                maxLength={80}
                disabled={item.enquiry_id === null}
                value={item.enquiry_id ?? ""}
                placeholder="Missing source ID"
                onChange={(e) => change({ enquiry_id: e.target.value })}
              />
            </label>
            <label>
              Expected branch
              <input
                value={item.branch}
                maxLength={80}
                onChange={(e) => change({ branch: e.target.value })}
              />
            </label>
          </div>
          <div className="flag-row">
            <label>
              <input
                type="checkbox"
                checked={item.enquiry_id === null}
                onChange={(e) =>
                  change({ enquiry_id: e.target.checked ? null : "E-1" })
                }
              />
              Missing correlation ID
            </label>
          </div>
          <div className="studio-clock">
            <div className="between">
              <label>
                Age in seconds
                <input
                  type="number"
                  min={0}
                  max={604800}
                  value={age}
                  onChange={(e) =>
                    change({ age_seconds: Number(e.target.value) })
                  }
                />
              </label>
              <code>
                {age < 300
                  ? 300 - age + "s remaining"
                  : age === 300
                    ? "Deadline reached"
                    : age - 300 + "s past deadline"}
              </code>
            </div>
            <input
              type="range"
              aria-label="Move handoff clock"
              min={0}
              max={600}
              value={Math.min(age, 600)}
              onChange={(e) => change({ age_seconds: Number(e.target.value) })}
            />
            <div className="between">
              {[
                [0, "0s"],
                [300, "5 min deadline"],
                [600, "10m"],
              ].map(([s, label]) => (
                <button
                  key={s}
                  className="plain"
                  onClick={() => change({ age_seconds: Number(s) })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>
        <Destination item={item} change={change} />
      </div>
      <div className="studio-verdict panel">
        <h3>
          <RefreshCw />
          Decision preview
        </h3>
        <div role="status">
          {error ? (
            <p role="alert">{error}</p>
          ) : data ? (
            <>
              <Tag status={data.actual} />
              <p>{data.reason}</p>
            </>
          ) : (
            <LoaderCircle className="spin" />
          )}
        </div>
        <label>
          Expected result
          <select
            value={item.expected}
            onChange={(e) => change({ expected: e.target.value as Status })}
          >
            {outcomes.map((o) => (
              <option key={o} value={o}>
                {labels[o]}
              </option>
            ))}
          </select>
        </label>
        {data && (
          <>
            <div className={data.passed ? "passed" : "failed"}>
              {data.passed ? (
                <>
                  <CircleCheck />
                  Matches expectation
                </>
              ) : (
                <>
                  <CircleAlert />
                  Unexpected result
                </>
              )}
            </div>
            <h3>What would change?</h3>
            {(
              [
                ["beforeDeadline", "At 4m 59s"],
                ["atDeadline", "At 5m 00s"],
                ["withStaleRead", "Stale lookup"],
                ["withCorrectJob", "One correct, fresh job"],
              ] as const
            ).map(([k, name]) => (
              <div className="between variant" key={k}>
                {name}
                <Tag status={data[k]} />
              </div>
            ))}
          </>
        )}
        {send && (
          <button disabled={busy || !data} className="primary" onClick={send}>
            Save to inbox <ArrowUpRight />
          </button>
        )}
        <p className="hint">
          {send
            ? "Use synthetic data. Saving creates an isolated case and runs active routing rules."
            : "Preview only. No live records will be created."}
        </p>
      </div>
    </div>
  );
}
