import {
  ArrowUpRight,
  FileSearch,
  PackageSearch,
  Route,
  BookOpen,
  UserCheck,
  CornerDownRight,
} from "lucide-react";
import { relay, type Item, type State } from "./contract";
import type { Action } from "./Outcome";
import "./routing.css";

const stages: Record<string, [string, typeof Route]> = {
  classify: ["Identify issue", FileSearch],
  parcel: ["Read parcel", PackageSearch],
  policy: ["Look up rule", BookOpen],
  review: ["Human review", UserCheck],
  recommend: ["Recommend team", CornerDownRight],
};
export default function Routing({
  app,
  item,
  busy,
  act,
}: {
  app: State;
  item: Item;
  busy: string;
  act: Action;
}) {
  const route = item.routing;
  const chosen = item.result?.output.team;
  return (
    <section className="ex-routing" aria-label="LangGraph routing">
      <div className="ex-row">
        <h3>
          <Route /> LangGraph
        </h3>
        <button
          type="button"
          className="ex-subtle"
          disabled={!!busy}
          onClick={() => act("route")}
        >
          {busy === "route"
            ? "Checking…"
            : route
              ? "Run graph again"
              : "Run routing graph"}
        </button>
      </div>
      {route ? (
        <>
          <ol aria-label="Executed steps">
            {route.path.map((name) => {
              const [title, Icon] = stages[name] ?? [name, Route];
              const value =
                name === "classify"
                  ? route.intent
                  : name === "parcel"
                    ? route.parcel
                    : name === "policy"
                      ? "Support rules"
                      : route.team;
              return (
                <li key={name}>
                  <Icon />
                  <div>
                    <small>{title}</small>
                    <b>{value}</b>
                  </div>
                </li>
              );
            })}
          </ol>
          <div>
            <b>
              {route.team === "Review"
                ? "Ask a reviewer"
                : "Suggested team · " + route.team}
            </b>
            <p>{route.note}</p>
            {typeof chosen === "string" && (
              <small>
                {route.team === chosen
                  ? "Agent and graph agree on the team."
                  : "Agent suggested " +
                    chosen +
                    ". Review the difference."}{" "}
                Draft checks still apply.
              </small>
            )}
          </div>
          {route.trace ? (
            <div className="ex-row">
              <a
                href={relay(app.port, "traces", "live-" + route.trace.id)}
                target="_blank"
                rel="noreferrer"
              >
                Inspect graph trace <ArrowUpRight />
              </a>
              <small>{route.trace.spans} spans · 0 model calls</small>
            </div>
          ) : (
            <small role="status">
              {route.status === "disabled"
                ? "No trace key configured."
                : "Trace not confirmed. Check the connection in Relay."}{" "}
              The route was calculated in this app.
            </small>
          )}
        </>
      ) : (
        <small>
          Check the ticket against local rules and the fictional parcel ledger.
          This runs tools without a model or any changes to the draft.
        </small>
      )}
    </section>
  );
}
