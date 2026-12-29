import { useRef, useState } from "react";
import { ChevronUp, Timer, ScanSearch } from "lucide-react";
import type { External } from "./data";
import { analyze } from "./timing";
import "./waterfall.css";

type Span = External["spans"][number];
const ms = (value: number | null) =>
  value == null
    ? "—"
    : value.toLocaleString("en-US", { maximumFractionDigits: 3 }) + " ms";
const filters = {
  All: (_: Span) => true,
  Tools: (s: Span) => s.kind === "tool",
  Models: (s: Span) => s.kind === "model",
  Issues: (s: Span) => s.failed || (s.attempt ?? 1) > 1,
};
type Filter = keyof typeof filters;

export default function Waterfall({
  record: r,
  zoom,
}: {
  record: External;
  zoom: number;
}) {
  const { rows, largest, uncovered } = analyze(r);
  const failed = r.spans.findIndex((s) => s.failed);
  const [i, pick] = useState(failed === -1 ? (largest ?? 0) : failed);
  const [filter, set] = useState<Filter>("All");
  const [pan, shift] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const active = rows[i];
  const span = r.spans[i];
  const length = Math.max(r.ms, 0.001) / zoom;
  const center = span ? span.start + span.ms / 2 : r.ms / 2;
  const start = Math.max(
    0,
    Math.min(r.ms - length, pan == null ? center - length / 2 : r.ms * pan),
  );
  const end = start + length;
  function focus(index: number, next: Filter = "All") {
    set(next);
    pick(index);
    shift(null);
    requestAnimationFrame(() => {
      const el = list.current?.querySelector<HTMLButtonElement>(
        "[aria-pressed=true]",
      );
      if (el && list.current)
        list.current.scrollTop =
          el.offsetTop - list.current.clientHeight / 2 + el.offsetHeight / 2;
    });
  }
  return (
    <section className="dev-waterfall wb-stack" aria-label="Span inspector">
      <div className="wb-row">
        <div className="dev-kind" role="group" aria-label="Span types">
          {(Object.keys(filters) as Filter[]).map((k) => {
            const count = r.spans.filter(filters[k]).length;
            return (
              <button
                key={k}
                disabled={!count}
                aria-pressed={filter === k}
                onClick={() => focus(r.spans.findIndex(filters[k]), k)}
              >
                {k} {count}
              </button>
            );
          })}
        </div>
        {largest != null && (
          <button onClick={() => focus(largest)}>
            <Timer /> Most self time
          </button>
        )}
      </div>
      {uncovered == null ? (
        <small>
          Partial or inconsistent timings. Self time and gaps are unavailable.
        </small>
      ) : (
        <small>
          {ms(uncovered)} outside reported spans. Self time excludes child
          intervals, counting overlaps once.
        </small>
      )}
      {zoom > 1 && (
        <label className="dev-pan">
          <span>{ms(start)}</span>
          <input
            type="range"
            aria-label="Move waterfall window"
            min="0"
            max={1000 * (1 - 1 / zoom)}
            value={Math.round((1000 * start) / Math.max(r.ms, 0.001))}
            onChange={(e) => shift(+e.target.value / 1000)}
            disabled={!r.ms}
          />
          <span>{ms(Math.min(end, r.ms))}</span>
        </label>
      )}
      <div className="dev-span-grid">
        <div className="dev-waterfall-list" ref={list}>
          {r.spans.map((s, index) => {
            if (!filters[filter](s)) return null;
            const depth = rows[index].depth;
            const from = Math.max(start, s.start);
            const until = Math.min(end, s.start + s.ms);
            const color = s.failed
              ? "red"
              : s.kind === "model"
                ? "purple"
                : s.kind === "tool"
                  ? "amber"
                  : depth
                    ? "blue"
                    : "lime";
            return (
              <button
                className="dev-span"
                key={index}
                aria-pressed={index === i}
                onClick={() => focus(index, filter)}
              >
                <span style={{ paddingLeft: Math.min(depth, 3) * 8 }}>
                  <b>
                    {s.parent != null ? "↳ " : ""}
                    {s.name}
                  </b>
                  <small>
                    {s.kind} · {s.failed ? "Failed" : "Complete"}
                    {s.status ? " · HTTP " + s.status : ""}
                    {s.attempt ? " · attempt " + s.attempt : ""}
                    {s.error ? " · " + s.error : ""}
                    {s.node ? " · " + s.node : ""}
                  </small>
                </span>
                <span className="dev-track" aria-hidden="true">
                  {until >= from && (
                    <i
                      style={{
                        left:
                          Math.min(99, (100 * (from - start)) / length) + "%",
                        width: (100 * (until - from)) / length + "%",
                        background: "var(--" + color + ")",
                      }}
                    />
                  )}
                </span>
                <code>{ms(s.ms)}</code>
                {s.model && (
                  <small>
                    {s.model} · {s.input ?? "—"} in · {s.output ?? "—"} out
                    {s.first_token_ms != null &&
                      " · first token " + ms(s.first_token_ms)}
                    {s.cached != null && " · " + s.cached + " cached"}
                    {s.reasoning != null && " · " + s.reasoning + " reasoning"}
                  </small>
                )}
              </button>
            );
          })}
        </div>
        {span && active && (
          <div
            className="dev-span-detail"
            role="region"
            aria-label="Selected span"
          >
            <b>
              <ScanSearch /> {span.name}
            </b>
            <div className="dev-span-measures">
              <div>
                <small>Start</small>
                {ms(span.start)}
              </div>
              <div>
                <small>Duration</small>
                {ms(span.ms)}
              </div>
              <div>
                <small>Self time</small>
                {ms(active.self)}
              </div>
              <div>
                <small>Child overlap</small>
                {ms(active.overlap)}
              </div>
            </div>
            {span.kind === "model" && (
              <small>
                {span.usd != null
                  ? "$" + span.usd.toFixed(7) + " estimated"
                  : "Missing model price"}
              </small>
            )}
            {span.parent != null && r.spans[span.parent] && (
              <button onClick={() => focus(span.parent!)}>
                <ChevronUp /> Parent · {r.spans[span.parent].name}
              </button>
            )}
            {!!active.children.length && (
              <label>
                Child spans
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) focus(+e.target.value);
                  }}
                >
                  <option value="">
                    Choose one of {active.children.length}
                  </option>
                  {active.children.map((n) => (
                    <option key={n} value={n}>
                      {r.spans[n].name} · {ms(r.spans[n].ms)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
