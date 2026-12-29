import { useState } from "react";
import { ArrowUpRight, FileDown, Inbox } from "lucide-react";
import { stamp } from "../api";
import type { PageProps } from "../operations/shared";
import { duration } from "../observe/metrics";
import { saveFile } from "../workbench/shared";
import type { Invocation } from "./data";

export default function Requests({
  desk,
  items,
  guide,
}: PageProps & { items: Invocation[]; guide: () => void }) {
  const [query, search] = useState(""),
    [filter, select] = useState("");
  const rows = items.filter(
    (x) =>
      [
        x.client,
        x.agent,
        x.model,
        x.request_id,
        x.session_id,
        x.correlation_id,
        x.run && "#" + x.run,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (!filter ||
        (filter === "read" && x.reads > 0) ||
        (filter === "unread" && x.run && !x.reads) ||
        (filter === "replay" && x.replays) ||
        (filter === "held" && !x.passed)),
  );
  if (!items.length)
    return (
      <section className="wb-card wb-empty">
        <Inbox />
        <h3>No client requests yet</h3>
        <p>
          Use an invocation key in a local app to run a published agent. Client
          requests and later receipt reads will appear here.
        </p>
        <button onClick={guide}>See integration guide</button>
      </section>
    );
  return (
    <section className="wb-stack wb-card">
      <div className="wb-row">
        <h3>Client requests</h3>
        <small>
          Showing {rows.length} of {items.length} recent requests
        </small>
      </div>
      <p>
        Each row represents a client and request ID. A replay returns the saved
        result without another model call. A receipt read shows that Relay
        served the stored result. The client must still check it. Earlier
        versions did not count reads or replays.
      </p>
      <div className="wb-row">
        <input
          aria-label="Find client requests"
          type="search"
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder="Client, request ID, agent or #run"
        />
        <select
          aria-label="Filter client requests"
          value={filter}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">All requests</option>
          <option value="read">Receipt read</option>
          <option value="unread">No recorded read</option>
          <option value="replay">Replayed</option>
          <option value="held">Held or unfinished</option>
        </select>
        <button
          disabled={!rows.length}
          onClick={() => saveFile("relay-client-requests", rows)}
        >
          <FileDown />
          Export list
        </button>
      </div>
      {!rows.length && <p>No requests match these filters.</p>}
      {rows.map((row) => (
        <article key={row.id} className="client-request">
          <div>
            <b>{row.client}</b>
            <code>{row.request_id}</code>
            {row.session_id && <small>Session {row.session_id}</small>}
            {row.correlation_id && (
              <small>Correlation {row.correlation_id}</small>
            )}
            {row.delivery && (
              <button
                onClick={() => desk.jump("approvals", "return-" + row.delivery)}
              >
                App return #{row.delivery}
              </button>
            )}
            {row.traces.map((id) => (
              <button
                key={id}
                onClick={() => desk.jump("traces", "live-" + id)}
              >
                App trace #{id}
              </button>
            ))}
            <small>
              {stamp(row.created)} · {row.agent} v{row.version}
            </small>
          </div>
          <div>
            <strong className={row.passed ? "pj-ok" : "pj-hold"}>
              {row.run
                ? row.passed
                  ? "Checks passed"
                  : "Held or failed"
                : "No receipt yet"}
            </strong>
            {row.run && (
              <small>
                {row.model} · {row.ms == null ? "—" : duration(row.ms)}
              </small>
            )}
          </div>
          <div>
            <b>
              {row.reads
                ? row.reads + " receipt " + (row.reads === 1 ? "read" : "reads")
                : "No recorded read"}
            </b>
            <small>
              {row.read_at && stamp(row.read_at) + " · "}
              {row.replays} {row.replays === 1 ? "replay" : "replays"}
            </small>
          </div>
          {row.run ? (
            <button onClick={() => desk.jump("traces", row.run!)}>
              Trace #{row.run}
              <ArrowUpRight />
            </button>
          ) : (
            <small>Check with the same ID before retrying.</small>
          )}
        </article>
      ))}
    </section>
  );
}
