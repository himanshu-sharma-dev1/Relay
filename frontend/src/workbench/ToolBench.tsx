import ResultPane from "./ResultPane";
import { useState } from "react";
import { Braces, Clock3, ShieldCheck, Play, ArrowUpRight } from "lucide-react";
import { stamp } from "../api";
import { RequestState, useData, type PageProps } from "../operations/shared";
import type { Source } from "./shared";

type Field = {
  type: string;
  enum?: string[];
  default?: string;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
};
type Contract = {
  title: string;
  revision: number;
  role: string;
  input: { properties: Record<string, Field>; required: string[] };
  output: object;
  max_bytes: number;
  timeout_ms: number;
  risk: string;
};
type Event = {
  id: number;
  tool: string;
  status: string;
  ms: number;
  created: string;
  usage: { usd?: number; model?: string; input?: number; output?: number };
};
type Portfolio = {
  tools: Record<string, Contract>;
  events: Event[];
  approved?: string;
};
type Result = {
  event: number;
  status: string;
  ms: number;
  result: object | null;
};
type Discovery = {
  name: string;
  server: string;
  schema: object;
  previous: object | null;
  fingerprint: string;
  approved: boolean;
};
type Row = {
  ref?: string;
  title?: string;
  id?: string;
  project?: string;
  build?: number;
  watch?: number;
  repo?: string;
  number?: number;
  attempt?: number;
  result?: string;
};

export default function ToolBench({
  desk,
  docs,
}: { docs: Source[] } & PageProps) {
  const { data, busy, error, post } = useData<Portfolio>("tools", desk);
  const [selected, pick] = useState("orders"),
    [args, set] = useState<Record<string, unknown>>({}),
    [result, show] = useState<Result>(),
    [schema, inspect] = useState<Discovery>();
  if (!data)
    return (
      <RequestState
        title="tool contracts"
        error={error}
        retry={() => desk.load()}
      />
    );
  const tool = data.tools[selected],
    mcp = selected === "mcp_orders";
  const fields = Object.entries(tool.input.properties);
  const values = Object.fromEntries(
    fields
      .map(([key, f]) => [key, args[key] ?? f.default])
      .filter(([, v]) => v !== undefined && v !== ""),
  );
  const matches = Array.isArray(result?.result) ? (result.result as Row[]) : [];
  function update(k: string, v: unknown) {
    set({ ...args, [k]: v });
    show(undefined);
  }
  async function discover(op: string) {
    const next = await post<Discovery>(
      { op, fingerprint: schema?.fingerprint },
      op !== "discover",
    );
    inspect(op === "disable" ? undefined : next);
    show(undefined);
  }
  const changed =
    schema?.previous &&
    JSON.stringify(schema.previous) !== JSON.stringify(schema.schema);
  return (
    <div className="wb-output-split">
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <h3>
            <Braces /> Read tools
          </h3>
          <small>Private workspace · no model calls</small>
        </div>
        <label>
          Read tool
          <select
            disabled={busy}
            value={selected}
            onChange={(e) => {
              pick(e.target.value);
              set({});
              show(undefined);
            }}
          >
            {Object.entries(data.tools).map(([k, s]) => (
              <option value={k} key={k}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
        <div className="wb-row start">
          <code>
            {selected} · v{tool.revision}
          </code>
          <small>
            {tool.risk} · {tool.role} · {tool.timeout_ms / 1000}s max ·{" "}
            {tool.max_bytes / 1000} KB limit
          </small>
        </div>
        {mcp && (
          <div className="wb-indent wb-stack">
            <b>Parcel sandbox · local MCP over stdio</b>
            <p>
              {data.approved
                ? "Read approved " +
                  stamp(data.approved) +
                  ". The server schema is checked before every call."
                : "Inspect the read contract before allowing access to this fictional dispatch ledger."}
            </p>
            <div className="wb-row start">
              <button disabled={busy} onClick={() => discover("discover")}>
                Discover MCP tools
              </button>
              {schema && !schema.approved && (
                <button disabled={busy} onClick={() => discover("approve")}>
                  <ShieldCheck />
                  Approve this read
                </button>
              )}
              {data.approved && (
                <button disabled={busy} onClick={() => discover("disable")}>
                  Disable MCP read
                </button>
              )}
            </div>
            {schema && (
              <>
                <b>
                  {schema.server} / {schema.name} ·{" "}
                  {changed
                    ? "Schema changed"
                    : schema.approved
                      ? "Approved"
                      : "Review required"}
                </b>
                {changed && (
                  <details>
                    <summary>Previously approved schema</summary>
                    <pre>{JSON.stringify(schema.previous, null, 2)}</pre>
                  </details>
                )}
                <pre>{JSON.stringify(schema.schema, null, 2)}</pre>
              </>
            )}
          </div>
        )}
        {fields.map(([key, f]) => {
          const value = String(values[key] ?? "");
          if (f.type === "array")
            return (
              <details key={key}>
                <summary>Limit to selected documents</summary>
                {docs.length ? (
                  docs.map((d) => {
                    const ids = (values[key] || []) as number[];
                    return (
                      <label className="wb-check" key={d.id}>
                        <input
                          type="checkbox"
                          checked={ids.includes(d.id)}
                          onChange={() =>
                            update(
                              key,
                              ids.includes(d.id)
                                ? ids.filter((id) => id !== d.id)
                                : [...ids, d.id],
                            )
                          }
                        />
                        {d.title}
                      </label>
                    );
                  })
                ) : (
                  <button onClick={() => desk.go("knowledge")}>
                    Add a document
                  </button>
                )}
              </details>
            );
          return (
            <label key={key}>
              {key}
              {tool.input.required.includes(key)
                ? " · required"
                : " · optional"}
              {f.enum ? (
                <select
                  value={value}
                  onChange={(e) => update(key, e.target.value)}
                >
                  {f.enum.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ) : (
                <input
                  aria-label={"Tool " + key}
                  type={f.type === "integer" ? "number" : "text"}
                  min={f.minimum}
                  max={f.maximum}
                  maxLength={f.maxLength}
                  value={value}
                  onChange={(e) =>
                    update(
                      key,
                      f.type === "integer" && e.target.value
                        ? Number(e.target.value)
                        : e.target.value,
                    )
                  }
                />
              )}
            </label>
          );
        })}
        {["orders", "mcp_orders"].includes(selected) && (
          <small>
            Try PKG-104 in transit, PKG-205 delivered, PKG-356 held or PKG-999
            for no match.
          </small>
        )}
        <div className="wb-row">
          <button
            disabled={busy || (mcp && !data.approved)}
            className="primary"
            onClick={async () => {
              show(undefined);
              show(
                await post<Result>({
                  op: "read",
                  tool: selected,
                  arguments: values,
                }),
              );
            }}
          >
            <Play />
            Run read
          </button>
          <details>
            <summary>Input and output schema</summary>
            <pre>
              {JSON.stringify(
                { input: tool.input, output: tool.output },
                null,
                2,
              )}
            </pre>
          </details>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
      <div className="wb-stack tool-side">
        {result && (
          <ResultPane identity={result.event}>
            <div className="wb-card wb-stack">
              <b>
                Read #{result.event} ·{" "}
                {result.status === "empty" ? "No matches" : result.status} ·{" "}
                {result.ms.toFixed(1)} ms
              </b>
              {result.status === "ok" ? (
                <>
                  <div className="wb-row start">
                    {matches.map((row, i) =>
                      row.ref ? (
                        <button
                          key={i}
                          onClick={() => desk.jump("knowledge", row.ref!)}
                        >
                          {row.title} · {row.ref}
                          <ArrowUpRight />
                        </button>
                      ) : row.id ? (
                        <button
                          key={i}
                          onClick={() => desk.jump("fielddesk", row.id!)}
                        >
                          {row.project} · {row.id}
                          <ArrowUpRight />
                        </button>
                      ) : row.build && row.watch ? (
                        <button
                          key={i}
                          onClick={() => {
                            desk.focusedBuild.current = {
                              watch: row.watch!,
                              id: row.build!,
                              key: "#" + row.number + "." + row.attempt,
                            };
                            desk.go("builds");
                          }}
                        >
                          {row.repo} #{row.number}.{row.attempt} · {row.result}
                        </button>
                      ) : null,
                    )}
                  </div>
                  <pre>{JSON.stringify(result.result, null, 2)}</pre>
                </>
              ) : (
                <p>
                  {mcp
                    ? "Check the reference, approval and server schema."
                    : "Review the inputs or open the source."}
                </p>
              )}
            </div>
          </ResultPane>
        )}
        <section className="wb-card wb-stack tool-log">
          <div className="wb-row">
            <h3>
              <Clock3 />
              Recent tool activity
            </h3>
            <small>Latest {data.events.length} events · no payloads</small>
          </div>
          {data.events.length ? (
            data.events.map((e) => (
              <div key={e.id} className="wb-row">
                <b>
                  #{e.id} {e.tool} · {e.status}
                </b>
                <small>
                  {stamp(e.created)} · {e.ms.toFixed(1)} ms{" "}
                  {e.usage.model &&
                    ` · ${e.usage.model} · ${e.usage.input ?? "—"} in / ${e.usage.output ?? "—"} out · ${e.usage.usd != null ? "$" + e.usage.usd.toFixed(7) : "unpriced"}`}
                </small>
              </div>
            ))
          ) : (
            <p>
              Read an example order above to see its timing and status here.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
