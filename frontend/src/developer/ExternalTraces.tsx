import { useState } from "react";
import { Cable, Download, Network } from "lucide-react";
import { stamp } from "../api";
import { saveFile } from "../workbench/shared";
import { duration } from "../observe/metrics";
import type { External } from "./data";
export default function ExternalTraces({
  records,
  guide,
}: {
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
      ...r.spans.map((s) => s.name),
    ]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase()),
  );
  const active = rows.find((r) => r.id === id) ?? rows[0];
  return records.length ? (
    <div className="wb-layout">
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
            onClick={() => pick(r.id)}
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
      {active ? <Tree record={active} /> : <p>No matching app traces.</p>}
    </div>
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
function Tree({ record: r }: { record: External }) {
  const depth: number[] = [];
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
      </div>
      <div>
        {r.spans.map((s, i) => {
          depth[i] = s.parent === null ? 0 : depth[s.parent] + 1;
          return (
            <div className="dev-span" key={i}>
              <div style={{ paddingLeft: Math.min(depth[i], 4) * 10 }}>
                <b>
                  {s.parent != null ? "↳ " : ""}
                  {s.name}
                </b>
                <small>
                  {s.kind} · {s.failed ? "Failed" : "Complete"}
                </small>
              </div>
              <div className="dev-track">
                <i
                  style={{
                    left: (100 * s.start) / Math.max(r.ms, 0.001) + "%",
                    width: (100 * s.ms) / Math.max(r.ms, 0.001) + "%",
                    background: s.failed
                      ? "var(--red)"
                      : s.kind === "model"
                        ? "var(--purple)"
                        : depth[i]
                          ? "var(--blue)"
                          : "var(--lime)",
                  }}
                />
              </div>
              <code>{s.ms.toFixed(2)} ms</code>
              {s.model && (
                <small>
                  {s.model} · {s.input ?? "—"} in · {s.output ?? "—"} out
                </small>
              )}
            </div>
          );
        })}
      </div>
      <p>
        Times and usage come from the submitting application. Nested spans can
        overlap. This sample is separate from Relay’s own Gemini usage.
      </p>
    </section>
  );
}
