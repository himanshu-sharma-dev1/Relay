import { useState } from "react";
import {
  ArrowUpRight,
  KeyRound,
  ShieldCheck,
  History,
  Radio,
  Bot,
} from "lucide-react";
import { useData, type PageProps } from "./shared";
import { stamp } from "../api";
import type { Connections } from "../developer/data";

export default function ClientAccess({ desk }: PageProps) {
  const { data, error, busy, post } = useData<Connections>("developer", desk);
  const [filter, select] = useState("");
  const grants = data?.clients ?? [];
  const rows = grants.filter(
    (g) =>
      !filter ||
      (filter === "active" && g.enabled) ||
      (filter === "revoked" && g.revoked) ||
      g.kind === filter,
  );
  return (
    <section className="panel client-access">
      <div className="between">
        <h3>
          <KeyRound />
          App permissions
        </h3>
        <button onClick={() => desk.jump("activity", "access")}>
          <History />
          Key history
        </button>
      </div>
      <p>
        Browser access uses one local account. App keys can call one published
        version, compare fields or send spans. They cannot sign in to this
        workspace.
      </p>
      <div className="toolbar">
        <select
          value={filter}
          onChange={(e) => select(e.target.value)}
          aria-label="Show app permissions"
        >
          <option value="">All keys · {grants.length}</option>
          <option value="active">
            Active · {grants.filter((g) => g.enabled).length}
          </option>
          <option value="invoke">Agent clients</option>
          <option value="check">Data checks</option>
          <option value="ingest">Trace exporters</option>
          <option value="revoked">Revoked</option>
        </select>
        <button onClick={() => desk.go("developer")}>
          Manage keys <ArrowUpRight />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {rows.map((g) => (
        <article key={g.id} className="person">
          <div className="person-title">
            {g.kind === "invoke" ? (
              <Bot />
            ) : g.kind === "check" ? (
              <ShieldCheck />
            ) : (
              <Radio />
            )}
            <div>
              <b>
                {g.name} · #{g.id}
              </b>
              <small>
                {g.kind === "invoke"
                  ? g.agent + " · v" + g.version
                  : g.kind === "check"
                    ? "Data checks"
                    : "Trace intake"}{" "}
                · {g.last ? "Last used " + stamp(g.last) : "Unused"}
              </small>
            </div>
          </div>
          <div className="inline">
            <span className={g.enabled ? "active" : ""}>
              {g.revoked ? "Revoked" : g.enabled ? "Active" : "Version offline"}
            </span>
            {g.records > 0 && (
              <button
                className="plain"
                onClick={() =>
                  desk.jump(
                    "developer",
                    g.kind === "check"
                      ? "checks-" + g.application
                      : (g.kind === "invoke" ? "requests-" : "spans-") + g.id,
                  )
                }
              >
                {g.records}{" "}
                {g.kind === "invoke"
                  ? "request"
                  : g.kind === "check"
                    ? "check"
                    : "trace"}
                {g.records === 1 ? "" : "s"} <ArrowUpRight />
              </button>
            )}
            {!g.revoked && (
              <button
                disabled={busy}
                onClick={async () => {
                  if (
                    window.confirm(
                      "Revoke key #" +
                        g.id +
                        " for " +
                        g.name +
                        "? New requests will be denied.",
                    )
                  )
                    await post({ op: "revoke", id: g.id });
                }}
              >
                <ShieldCheck />
                Revoke
              </button>
            )}
          </div>
        </article>
      ))}
      {data && !rows.length && (
        <p>
          {filter
            ? "No keys match this filter."
            : "Connect a local application from Developer hub."}
        </p>
      )}
    </section>
  );
}
