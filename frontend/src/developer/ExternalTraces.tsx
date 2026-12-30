import { labels } from "./checks";
import Waterfall from "./Waterfall";
import RecordSplit from "../workbench/RecordSplit";
import { useState } from "react";
import { Cable, Download, Network } from "lucide-react";
import { stamp } from "../api";
import { saveFile } from "../workbench/shared";
import { duration } from "../observe/metrics";
import type { PageProps } from "../operations/shared";
import type { External } from "./data";
export default function ExternalTraces({
  records,
  guide,
  desk,
  onSelect,
}: PageProps & {
  onSelect?: (id: number) => void;
  records: External[];
  guide: () => void;
}) {
  const [q, search] = useState(""),
    [id, pick] = useState<number>();
  const rows = records.filter((r) =>
    [
      r.name,
      r.client,
      r.format === "otlp" ? "OpenTelemetry OTLP" : "",
      r.trace_id,
      r.session_id,
      r.correlation_id,
      r.agent,
      ...r.spans.map((s) => s.name),
    ]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase()),
  );
  const active = rows.find((r) => r.id === id) ?? rows[0];
  return records.length ? (
    <RecordSplit label="app traces" active={desk.entry}>
      <aside className="wb-card wb-list">
        <input
          type="search"
          aria-label="Filter app traces"
          value={q}
          onChange={(e) => search(e.target.value)}
          placeholder="Find trace or tool"
        />
        {rows.map((r) => (
          <button
            aria-pressed={r.id === active?.id}
            key={r.id}
            onClick={() => {
              pick(r.id);
              onSelect?.(r.id);
            }}
          >
            <Network />
            <span>
              <b>{r.name}</b>
              <small>
                {r.client} · {stamp(r.created)}
              </small>
              <small>
                {duration(r.ms)} · {r.spans.length} spans ·{" "}
                {r.failed ? "Error" : r.incomplete ? "Partial" : "Complete"}
              </small>
            </span>
          </button>
        ))}
      </aside>
      {active ? (
        <Tree key={active.id} record={active} desk={desk} />
      ) : (
        <p>No matching app traces.</p>
      )}
    </RecordSplit>
  ) : (
    <div className="wb-card wb-empty">
      <Cable />
      <h3>Trace an app outside Relay</h3>
      <p>
        Send spans from OpenTelemetry, a Python function or LangChain. No model
        is needed.
      </p>
      <button onClick={guide}>See integration guide</button>
    </div>
  );
}
function Tree({ record: r, desk }: PageProps & { record: External }) {
  const [zoom, setZoom] = useState(1);
  const model = r.spans.filter((s) => s.kind === "model");
  const price =
    model.length && model.every((x) => x.usd != null)
      ? "$" + model.reduce((a, b) => a + (b.usd || 0), 0).toFixed(7)
      : "—";
  return (
    <section className="wb-card wb-stack">
      <div className="wb-row">
        <div>
          <h3>{r.name}</h3>
          <p>
            {r.client} · {stamp(r.created)}
          </p>
        </div>
        <button onClick={() => saveFile("relay-external-" + r.id, r)}>
          <Download />
          Export spans
        </button>
      </div>
      <div className="wb-row">
        <code>{r.trace_id}</code>
        <small>
          {r.format === "otlp"
            ? "OpenTelemetry · OTLP/HTTP"
            : "Relay SDK · HTTP"}
        </small>
      </div>
      {r.check && r.application && (
        <div className="wb-row">
          <span>Latest data check · {labels[r.check.state]}</span>
          <button
            onClick={() =>
              desk.jump(
                "developer",
                "checks-" + r.application + "-" + r.check!.id,
              )
            }
          >
            Open check #{r.check.id}
          </button>
        </div>
      )}
      {(r.session_id || r.correlation_id || r.invocation) && (
        <div className="wb-row start">
          {r.session_id && <code>Session {r.session_id}</code>}
          {r.session_id && r.application && (
            <button
              onClick={() => desk.jump("traces", "session-trace-" + r.id)}
            >
              Follow session
            </button>
          )}
          {r.correlation_id && <code>Correlation {r.correlation_id}</code>}
          {r.invocation && (
            <button
              onClick={() =>
                desk.jump("developer", "invocation-" + r.invocation)
              }
            >
              Request #{r.invocation} · {r.reads}{" "}
              {r.reads === 1 ? "read" : "reads"} · {r.replays}{" "}
              {r.replays === 1 ? "replay" : "replays"}
            </button>
          )}
          {r.run && (
            <button onClick={() => desk.jump("traces", r.run!)}>
              Agent run #{r.run}
            </button>
          )}
        </div>
      )}
      {r.incomplete && (
        <p className="wb-notice">
          Parent spans are missing. Refresh after the exporter sends the
          remaining spans.
        </p>
      )}
      <div className="wb-row">
        <b>{duration(r.ms)}</b>
        <b>{r.spans.length} spans</b>
        <b>{model.length} models</b>
        <b>Est. {price}</b>
        <label>
          Waterfall zoom
          <select value={zoom} onChange={(e) => setZoom(+e.target.value)}>
            {[1, 2, 4, 8].map((n) => (
              <option key={n} value={n}>
                {n}×
              </option>
            ))}
          </select>
        </label>
      </div>
      <Waterfall record={r} zoom={zoom} />
      <p>
        Times and usage come from the submitting application. Nested spans can
        overlap. This sample is separate from Relay’s own Gemini usage.
      </p>
    </section>
  );
}
