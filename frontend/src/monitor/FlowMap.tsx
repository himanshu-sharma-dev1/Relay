import { useState, type CSSProperties } from "react";
import { ArrowRight, MousePointer2, Waypoints } from "lucide-react";
import { labels, title, type Status } from "../api";
import { attempts, colors, type Drill, type Flow } from "./model";

const height = 300;
const order: Status[] = [
  "verified",
  "pending",
  "mismatch",
  "missing",
  "duplicate",
  "unknown",
];
const rank = (v: string) =>
  [
    "success",
    "submitted",
    "timeout",
    "error",
    "no_trigger",
    "unreported",
  ].indexOf(v);
const count = (flows: Flow[]) => flows.reduce((n, f) => n + f.count, 0);

function layout(flows: Flow[]) {
  const sources = Array.from(new Set(flows.map((f) => f.attempt))).sort(
    (a, b) => rank(a) - rank(b),
  );
  const targets = order.filter((o) => flows.some((f) => f.status === o));
  const largestSource = Math.max(
    1,
    ...sources.map((x) => count(flows.filter((i) => i.attempt === x))),
  );
  const largestTarget = Math.max(
    1,
    ...targets.map((x) => count(flows.filter((i) => i.status === x))),
  );
  const unit = Math.min(
    18,
    35 / largestSource,
    35 / largestTarget,
    (height * 0.63) / (sources.length * largestSource),
    (height * 0.63) / (targets.length * largestTarget),
  );
  const width = (f: Flow) => f.count * unit;
  function offset(row: number, rows: number, group: Flow[], f: Flow) {
    const top = ((row + 0.5) * height) / rows - (count(group) * unit) / 2;
    return top + count(group.slice(0, group.indexOf(f))) * unit + width(f) / 2;
  }
  const lines = flows.map((f) => {
    const src = flows
      .filter((i) => i.attempt === f.attempt)
      .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
    const dst = flows
      .filter((i) => i.status === f.status)
      .sort((a, b) => rank(a.attempt) - rank(b.attempt));
    const y1 = offset(sources.indexOf(f.attempt), sources.length, src, f);
    const y2 = offset(targets.indexOf(f.status), targets.length, dst, f);
    return {
      f,
      path: "M0," + y1 + " C 204," + y1 + " 196," + y2 + " 400," + y2,
      weight: width(f),
    };
  });
  return { sources, targets, lines };
}
type Focus = Partial<Pick<Flow, "attempt" | "status">>;
export default function FlowMap({
  flows,
  drill,
}: {
  flows: Flow[];
  drill: Drill;
}) {
  const [focus, hover] = useState<Focus>({});
  const { sources, targets, lines } = layout(flows);
  function active({ attempt, status }: Focus) {
    return (
      (!focus.status || !status || focus.status === status) &&
      (!focus.attempt || !attempt || focus.attempt === attempt)
    );
  }
  const readable = (s: string) => attempts[s] ?? title(s);
  const focused = focus.attempt || focus.status;
  const matching = flows.filter(active);
  const open = ({ attempt, status }: Focus) =>
    drill({ q: attempt ? "attempt:" + attempt : "", status: status || "all" });
  const handlers = (state: Focus) => ({
    onMouseEnter: () => hover(state),
    onFocus: () => hover(state),
    onBlur: () => hover({}),
    onClick: () => open(state),
  });
  return (
    <section className="panel flow-box">
      <div className="between">
        <h3>
          <Waypoints />
          Handoff map
        </h3>
        <small>Latest attempt per enquiry</small>
      </div>
      {flows.length ? (
        <>
          <div className="between flow-labels">
            <span>Workflow</span>
            <span>Destination</span>
          </div>
          <div className="map-layout" onMouseLeave={() => hover({})}>
            <div
              className="map-axis"
              style={{ gridTemplateRows: "repeat(" + sources.length + ",1fr)" }}
            >
              {sources.map((attempt) => {
                const n = count(flows.filter((f) => f.attempt === attempt));
                return (
                  <button
                    key={attempt}
                    aria-label={"Workflow " + readable(attempt) + " " + n}
                    className={
                      matching.some((f) => f.attempt === attempt)
                        ? ""
                        : "muted-link"
                    }
                    {...handlers({ attempt })}
                  >
                    <span>{readable(attempt)}</span>
                    <b>{n}</b>
                  </button>
                );
              })}
            </div>
            <svg
              className="flow-lines"
              viewBox={"0 0 400 " + height}
              preserveAspectRatio="none"
              role="group"
              aria-label="Workflow attempts linked to destination outcomes"
            >
              <defs>
                {targets.map((t) => (
                  <linearGradient
                    key={t}
                    id={"line-" + t}
                    x1="0"
                    y1="0"
                    x2="400"
                    y2="0"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop stopColor="var(--lime)" stopOpacity=".45" />
                    <stop
                      offset=".67"
                      stopColor={colors[t]}
                      stopOpacity=".93"
                    />
                    <stop offset="1" stopColor={colors[t]} />
                  </linearGradient>
                ))}
              </defs>
              {lines.map(({ f, path, weight }) => {
                const s =
                  readable(f.attempt) +
                  " to " +
                  labels[f.status] +
                  " · " +
                  f.count;
                return (
                  <g
                    key={s}
                    className={
                      (active(f) ? "" : "muted-link ") +
                      (focused && active(f) ? "selected" : "")
                    }
                    tabIndex={0}
                    role="button"
                    aria-label={s}
                    {...handlers(f)}
                    onKeyDown={(e) => {
                      if ([" ", "Enter"].includes(e.key)) {
                        e.preventDefault();
                        open(f);
                      }
                    }}
                  >
                    <path
                      className="ribbon"
                      d={path}
                      stroke={"url(#line-" + f.status + ")"}
                      strokeWidth={Math.max(1.5, weight - 0.8)}
                    />
                    <path
                      className="trace"
                      d={path}
                      stroke={colors[f.status]}
                      strokeWidth={1.2}
                    />
                    <path
                      className="pick-line"
                      d={path}
                      stroke="transparent"
                      strokeWidth={Math.max(11, weight)}
                    />
                  </g>
                );
              })}
            </svg>
            <div
              className="map-axis right-axis"
              style={{ gridTemplateRows: "repeat(" + targets.length + ",1fr)" }}
            >
              {targets.map((status) => {
                const n = count(flows.filter((f) => f.status === status));
                return (
                  <button
                    key={status}
                    style={{ "--tint": colors[status] } as CSSProperties}
                    aria-label={"Destination " + labels[status] + " " + n}
                    className={
                      matching.some((f) => f.status === status)
                        ? ""
                        : "muted-link"
                    }
                    {...handlers({ status })}
                  >
                    <span>{labels[status]}</span>
                    <b>{n}</b>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="map-caption">
            {focused ? (
              <>
                <b>{count(matching)}</b>{" "}
                {focus.attempt ? readable(focus.attempt) : "All attempts"}
                <ArrowRight />
                {focus.status ? labels[focus.status] : "All outcomes"}
              </>
            ) : (
              <>
                <MousePointer2 />
                Select a route or outcome to inspect its enquiries.
              </>
            )}
          </div>
        </>
      ) : (
        <div className="empty">No handoffs in this period.</div>
      )}
    </section>
  );
}
