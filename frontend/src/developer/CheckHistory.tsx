import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Download,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
} from "lucide-react";
import { saveFile } from "../workbench/shared";
import { api, stamp } from "../api";
import { labels, type DataCheck, type Codes } from "./checks";
import type { Desk } from "../useInbox";

const verdicts: Record<Codes, string> = {
  match: "Match",
  type: "Wrong type",
  extra: "Unexpected",
  missing: "Missing",
  changed: "Changed",
};
export function Verdict({ status }: { status?: Codes }) {
  if (!status) return <span>—</span>;
  const pass = status === "match";
  return (
    <span className={pass ? "pj-ok" : "pj-hold"}>
      {pass ? <CheckCircle2 /> : <AlertTriangle />}
      {verdicts[status]}
    </span>
  );
}

export type Preview = Pick<DataCheck, "fields"> & {
  state: "hold" | "match";
  observed?: never;
};
export function FieldVerdicts({ row }: { row: DataCheck | Preview }) {
  const fields = Array.from(
    new Set([...Object.keys(row.fields), ...Object.keys(row.observed ?? {})]),
  );
  const failed = ["hold", "reported_mismatch"].includes(row.state);
  return (
    <div className="wb-stack data-verdict">
      <div className="wb-row">
        <b className={failed ? "pj-hold" : "pj-ok"}>{labels[row.state]}</b>
        <small>
          {"id" in row
            ? "Check #" + row.id + " · Key #" + row.client
            : "Preview · Nothing saved"}
        </small>
      </div>
      <div className={"dc-fields" + (row.observed ? " with-observation" : "")}>
        <div>
          <small>Field</small>
          <small>Output</small>
          {row.observed && <small>App read</small>}
        </div>
        {fields.map((f) => (
          <div key={f}>
            <code>{f}</code>
            <Verdict status={row.fields[f]} />
            {row.observed && <Verdict status={row.observed[f]} />}
          </div>
        ))}
      </div>
      <p>
        {!("id" in row)
          ? failed
            ? "Correct the output and compare again."
            : "All supplied fields match the reference. No destination was checked."
          : row.observed
            ? "The caller supplied the destination read. Relay has no independent reader for this record."
            : failed
              ? "Inspect the differences. Check a corrected answer with a new request ID."
              : "The source matches. No destination read has been supplied."}
      </p>
    </div>
  );
}

export default function CheckHistory({
  desk,
  app,
  latest,
  title,
}: {
  desk: Desk;
  app: number;
  latest?: number;
  title: string;
}) {
  const [rows, update] = useState<DataCheck[]>([]);
  const [selected, select] = useState<number | undefined>(latest);
  const [pinned, pin] = useState<DataCheck>();
  const [loading, wait] = useState(true);
  const [error, fail] = useState("");
  const [revision, refresh] = useState(0);
  useEffect(() => {
    select(latest);
  }, [latest]);
  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    let timer: number;
    async function load() {
      try {
        const result = await api<{ items: DataCheck[]; focus?: DataCheck }>(
          "developer/checks?application=" +
            app +
            (selected ? "&focus=" + selected : ""),
          undefined,
          controller.signal,
        );
        if (!disposed) {
          update(result.items);
          pin(result.focus);
          fail("");
        }
      } catch (e) {
        if (!disposed)
          fail(e instanceof Error ? e.message : "Could not load data checks.");
      } finally {
        if (!disposed) {
          wait(false);
          timer = window.setTimeout(load, 5000);
        }
      }
    }
    void load();
    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [app, revision, selected, desk.version]);
  const current =
    rows.find((r) => r.id === selected) ??
    (selected ? (pinned?.id === selected ? pinned : undefined) : rows[0]);
  const earlier = current && !rows.some((r) => r.id === current.id);
  return (
    <section
      className="wb-card wb-stack dc-history"
      aria-label="Data check history"
    >
      <div className="wb-row">
        <h3>Recent data checks · {title}</h3>
        <button
          aria-label="Refresh data checks"
          onClick={() => refresh((v) => v + 1)}
        >
          <RotateCw /> Refresh
        </button>
      </div>
      {error && (
        <div className="wb-row">
          <p role="alert">{error} Results shown may be out of date.</p>
          {selected && (
            <button
              onClick={() => {
                select(undefined);
                desk.remember("checks-" + app);
              }}
            >
              Show latest checks
            </button>
          )}
        </div>
      )}
      {!rows.length ? (
        <p role="status">
          {loading
            ? "Looking for checks…"
            : error
              ? "Retry after reconnecting."
              : "Waiting for the first check. Send the example above or run the snippet in your app."}
        </p>
      ) : (
        <>
          <small>
            {rows.length} recent {rows.length === 1 ? "check" : "checks"} ·
            refreshes every 5 s · field values omitted
          </small>
          <div className="dc-split">
            <div className="dc-items" aria-label="Saved checks">
              {rows.map((r) => (
                <button
                  key={r.id}
                  aria-pressed={current?.id === r.id}
                  onClick={() => {
                    select(r.id);
                    desk.remember("checks-" + app + "-" + r.id);
                  }}
                >
                  <b>{r.request_id}</b>
                  <small>
                    {labels[r.state]} · {stamp(r.created)}
                  </small>
                </button>
              ))}
            </div>
            {current ? (
              <div className="wb-stack">
                {earlier && <b>Earlier check · {current.request_id}</b>}
                <FieldVerdicts row={current} />
                <div className="wb-row start">
                  <button
                    onClick={() =>
                      saveFile("relay-check-" + current.id, {
                        schema: "relay-check/1",
                        check: current.id,
                        created: current.created,
                        state: current.state,
                        fields: current.fields,
                        destination: current.observed
                          ? {
                              source: "caller",
                              fields: current.observed,
                              reported: current.reported,
                            }
                          : null,
                        trace: current.trace,
                      })
                    }
                  >
                    <Download />
                    Export verdict
                  </button>
                  {current.trace && (
                    <button
                      onClick={() =>
                        desk.jump("traces", "live-" + current.trace)
                      }
                    >
                      Open trace #{current.trace} <ArrowUpRight />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <p>
                {error
                  ? "This check is unavailable."
                  : "Loading the selected check…"}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
