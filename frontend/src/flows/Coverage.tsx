import { useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  Download,
  Layers,
  ListFilter,
  LoaderCircle,
} from "lucide-react";
import { stamp, title } from "../api";
import { csvDownload } from "../operations/shared";
import { catalog, type Report } from "./model";
import type { Editor } from "./useEditor";
import "./coverage.css";

export function BatchActions({ ed }: { ed: Editor }) {
  return (
    <div className="batch-tools">
      {!!ed.data?.flows.length && (
        <label>
          Compare against
          <select
            value={ed.baseline}
            onChange={(e) => ed.compare(e.target.value)}
          >
            <option value="">Draft only</option>
            {ed.data.flows.map((f) => (
              <optgroup label={f.name} key={f.id}>
                {Array.from({ length: Math.min(f.version, 30) }, (_, i) => (
                  <option key={i} value={f.id + "." + (f.version - i)}>
                    {f.name} · v{f.version - i}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      <button
        onClick={ed.rehearse}
        disabled={!ed.data?.cases.length || !!ed.busy}
      >
        {ed.busy === "rehearse" ? (
          <LoaderCircle className="spin" />
        ) : (
          <Layers />
        )}
        Rehearse {ed.data?.cases.length ?? 0}{" "}
        {ed.data?.cases.length === 1 ? "enquiry" : "enquiries"}
      </button>
      <small>Read-only · latest 200 matching this search</small>
    </div>
  );
}
type Filter = "all" | "action" | "blocked" | "changed" | "pass";
export function Coverage({ ed, result }: { ed: Editor; result: Report }) {
  const [filter, set] = useState<Filter>("all");
  const [focus, only] = useState("");
  const { cases, visits, baseline } = result;
  const matched = cases.filter(
    (i) =>
      (!focus || i.path.includes(focus)) &&
      {
        all: true,
        action: i.effects > 0,
        blocked: i.blocked,
        changed: i.changed,
        pass: !i.blocked && !i.effects,
      }[filter],
  );
  const uncovered = ed.graph.nodes.filter((n) => !visits[n.id]);
  const csv = () =>
    csvDownload("relay-rehearsal.csv", [
      [
        "Enquiry",
        "Outcome",
        "Disposition",
        "Proposed actions",
        "Prior actions",
        "Prior blocked",
        "Effect changed",
        "Path",
        "Checked at",
      ],
      ...matched.map((i) => [
        i.key,
        i.status,
        i.blocked ? "Blocked" : i.effects ? "Would change" : "No action",
        i.effects,
        i.previous ?? null,
        i.wasBlocked?.toString() ?? null,
        i.changed?.toString() ?? null,
        i.path.join(" -> "),
        result.asOf,
      ]),
    ]);
  return (
    <div className="coverage">
      <div className="between">
        <button onClick={ed.closeReport} className="plain">
          <ChevronLeft /> Single case
        </button>
        <button aria-label="Export rehearsal" onClick={csv}>
          <Download /> CSV
        </button>
      </div>
      <section>
        <small>Rehearsal · {stamp(result.asOf)}</small>
        <h3>
          {cases.length} checked · {result.paths}{" "}
          {result.paths === 1 ? "path" : "paths"}
        </h3>
        <p>
          {cases.filter((i) => i.effects).length} would change ·{" "}
          {cases.filter((i) => i.blocked).length} blocked
        </p>
        {baseline && (
          <p>
            <b>{cases.filter((i) => i.changed).length} different</b> from{" "}
            {baseline}
          </p>
        )}
        {result.truncated && <p>Showing the newest {result.limit} matches.</p>}
        <div className="coverage-strip">
          {ed.graph.nodes.map((n) => (
            <button
              key={n.id}
              title={n.id + " · " + (visits[n.id] || 0) + " visits"}
              aria-label={"Show visits to " + n.id}
              aria-pressed={focus === n.id}
              className={visits[n.id] ? "hit" : ""}
              onClick={() => only(focus === n.id ? "" : n.id)}
            />
          ))}
        </div>
        <small>
          {ed.graph.nodes.length - uncovered.length} of {ed.graph.nodes.length}{" "}
          steps visited
        </small>
        {uncovered.length > 0 && (
          <p>
            Unvisited ·{" "}
            {uncovered
              .map((n) => catalog[n.kind][0] + " (" + n.id + ")")
              .join(", ")}
          </p>
        )}
      </section>
      <label className="coverage-filter">
        <ListFilter />
        <select
          aria-label="Rehearsal filter"
          value={filter}
          onChange={(e) => set(e.target.value as Filter)}
        >
          <option value="all">All results</option>
          <option value="action">Would change</option>
          <option value="pass">No action</option>
          <option value="blocked">Blocked</option>
          {baseline && <option value="changed">Different from baseline</option>}
        </select>
      </label>
      <small>
        {matched.length} shown {focus && " · Step " + focus} · Select for a
        fresh preview
      </small>
      {matched.map((i) => (
        <button
          key={i.id}
          aria-label={"Select rehearsal " + i.key}
          className="coverage-case"
          onClick={() => ed.pick(i.id)}
        >
          <div>
            <b>{i.key}</b>
            <small>
              {title(i.status)} {i.changed && " · Changed"}
            </small>
          </div>
          <code>
            {baseline && (i.wasBlocked ? "Blocked" : i.previous)}
            {baseline && " → "}
            {i.blocked ? "Blocked" : i.effects + " steps"}
          </code>
          <ArrowRight />
        </button>
      ))}
      {!matched.length && (
        <p>
          No matching paths. Change the filter or try another enquiry search.
        </p>
      )}
    </div>
  );
}
