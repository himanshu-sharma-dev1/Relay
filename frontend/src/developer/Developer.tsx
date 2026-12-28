import { useState } from "react";
import {
  KeyRound,
  ShieldCheck,
  RefreshCw,
  PlugZap,
  Eye,
  Copy,
  Check,
  Plus,
  ArrowUpRight,
} from "lucide-react";
import { stamp } from "../api";
import { Frame, Tabs, type Registry } from "../workbench/shared";
import { useData, type PageProps } from "../operations/shared";
import { call, type Connections } from "./data";
import Guide from "./Guide";
import Tester from "./Tester";
import Requests from "./Requests";
import ExternalTraces from "./ExternalTraces";
import "./client.css";

const modes = [
  "Clients",
  "Client requests",
  "App traces",
  "Request tester",
  "Integration guide",
] as const;
export default function Developer({ desk }: PageProps) {
  const source = desk.entry?.match(/^(requests|spans)-(\d+)$/);
  const [scoped, restrict] = useState(source?.[2]);
  const clients = useData<Connections>(
      scoped ? "developer?grant=" + scoped : "developer",
      desk,
    ),
    registry = useData<Registry>("registry", desk);
  const [mode, change] = useState<(typeof modes)[number]>(
    desk.entry === "requests" || source?.[1] === "requests"
      ? "Client requests"
      : desk.entry === "spans" || source?.[1] === "spans"
        ? "App traces"
        : desk.entry?.startsWith("guide")
          ? "Integration guide"
          : "Clients",
  );
  const [kind, select] = useState<"invoke" | "ingest">("invoke"),
    [name, type] = useState(""),
    [agent, pick] = useState<number>();
  const [key, setKey] = useState<string>(),
    [visible, reveal] = useState(false),
    [message, say] = useState("");
  const grants = clients.data?.clients ?? [],
    traces = clients.data?.traces ?? [];
  const candidates =
    registry.data?.agents
      .filter((a) => a.project !== "devops")
      .flatMap((a) => a.versions.filter((v) => v.id === a.published)) ?? [];
  const selected = candidates.find((a) => a.id === agent) ?? candidates[0];
  function clear() {
    setKey(undefined);
    reveal(false);
    say("");
  }
  async function issue() {
    const created = await clients.post<{ secret: string }>({
      op: "issue",
      kind,
      name,
      revision: kind === "invoke" ? selected?.id : undefined,
    });
    if (created) {
      clear();
      setKey(created.secret);
      type("");
    }
  }
  return (
    <Frame
      category="Connect / Local API"
      title="Developer hub"
      description="Connect your app to a published agent or send execution traces from your own code."
      error={clients.error || registry.error}
      busy={clients.busy}
      tools={
        <>
          <button aria-label="Refresh clients" onClick={() => desk.load()}>
            <RefreshCw />
          </button>
          <button onClick={() => desk.go("agents")}>
            Agent studio <ArrowUpRight />
          </button>
        </>
      }
    >
      <div className="wb-stack">
        <div className="wb-row">
          <Tabs
            tabs={modes}
            value={mode}
            onChange={(value) => {
              clear();
              restrict(undefined);
              change(value);
            }}
          />
          <small>
            {grants.filter((k) => k.enabled).length} active keys ·{" "}
            {traces.length} recent app traces
          </small>
        </div>
        {scoped && (
          <div className="wb-row wb-indent">
            <b>
              Client #{scoped} ·{" "}
              {grants.find((g) => g.id === Number(scoped))?.name}
            </b>
            <button onClick={() => restrict(undefined)}>
              Show all clients
            </button>
          </div>
        )}
        {mode === "Integration guide" ? (
          <Guide initial={desk.entry?.slice(6)} />
        ) : mode === "Request tester" ? (
          <Tester refresh={() => desk.load()} />
        ) : mode === "Client requests" ? (
          <Requests
            desk={desk}
            items={clients.data?.requests ?? []}
            guide={() => change("Integration guide")}
          />
        ) : mode === "App traces" ? (
          <ExternalTraces
            records={traces}
            guide={() => change("Integration guide")}
          />
        ) : (
          <>
            <div className="dev-columns">
              <section className="wb-card wb-stack">
                <div className="wb-row">
                  <h3>
                    <KeyRound /> Client access
                  </h3>
                  <code>Loopback only</code>
                </div>
                {key ? (
                  <>
                    <b>Save this key now</b>
                    <p>
                      Relay only stores a fingerprint. Leaving this screen hides
                      this key permanently.
                    </p>
                    <div className="wb-row">
                      <input
                        readOnly
                        aria-label="New client key"
                        type={visible ? "text" : "password"}
                        autoComplete="off"
                        value={key}
                      />
                      <button
                        aria-label="Show or hide key"
                        onClick={() => reveal(!visible)}
                      >
                        <Eye />
                      </button>
                      <button
                        aria-label="Copy client key"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(key);
                            say("Copied.");
                          } catch {
                            say("Show and copy the key manually.");
                          }
                        }}
                      >
                        <Copy />
                      </button>
                    </div>
                    <div className="wb-row">
                      <button
                        onClick={async () => {
                          try {
                            const r = await call("status", key, {});
                            say("Connected · " + r.name);
                            await desk.load();
                          } catch {
                            say(
                              "Access unavailable. Check publication or revocation.",
                            );
                          }
                        }}
                      >
                        <PlugZap />
                        Test key
                      </button>
                      <button className="primary" onClick={clear}>
                        <Check />
                        Done
                      </button>
                    </div>
                    {message && <div role="status">{message}</div>}
                  </>
                ) : (
                  <>
                    <label>
                      Client name
                      <input
                        maxLength={70}
                        placeholder="Local ticket service"
                        value={name}
                        onChange={(e) => type(e.target.value)}
                      />
                    </label>
                    <label>
                      Permission
                      <select
                        value={kind}
                        onChange={(e) =>
                          select(e.target.value as "invoke" | "ingest")
                        }
                      >
                        <option value="invoke">Invoke a published agent</option>
                        <option value="ingest">Write app traces</option>
                      </select>
                    </label>
                    {kind === "invoke" ? (
                      selected ? (
                        <>
                          <label>
                            Published version
                            <select
                              value={selected.id}
                              onChange={(e) => pick(Number(e.target.value))}
                            >
                              {candidates.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.name} · v{v.version}
                                </option>
                              ))}
                            </select>
                          </label>
                          <p>
                            Each new input goes to Gemini with this version’s
                            instructions and attached sources.{" "}
                            {selected.tools.length
                              ? "Tools include " +
                                selected.tools.join(", ") +
                                ". "
                              : ""}
                            {selected.judge
                              ? "Up to two model calls. "
                              : "One model call. "}
                            Unpublishing this version suspends access.
                          </p>
                        </>
                      ) : (
                        <p>
                          Publish a text-based agent in Agent studio first.
                          GitHub build access stays in the private console.
                        </p>
                      )
                    ) : (
                      <p>
                        Send span metadata, duration and usage only. This
                        permission cannot invoke a model or read your other
                        traces.
                      </p>
                    )}
                    <button
                      className="primary"
                      disabled={
                        clients.busy ||
                        !name.trim() ||
                        (kind === "invoke" && !selected)
                      }
                      onClick={issue}
                    >
                      <Plus />
                      Create key
                    </button>
                  </>
                )}
                <p>
                  <ShieldCheck /> Keep the key in your client’s server
                  environment. Never include a key in a browser bundle or a
                  downloaded workflow.
                </p>
              </section>
              <section className="wb-card wb-stack">
                <h3>Connected clients</h3>
                {grants.map((g) => (
                  <article className="wb-indent" key={g.id}>
                    <div className="wb-row">
                      <strong>{g.name}</strong>
                      <span className={g.enabled ? "pj-ok" : "pj-hold"}>
                        {g.revoked
                          ? "Revoked"
                          : g.enabled
                            ? "Active"
                            : "Version offline"}
                      </span>
                    </div>
                    <small>
                      {g.agent ? g.agent + " · v" + g.version : "Trace intake"}{" "}
                      ·{" "}
                      {g.last
                        ? "Last used " + stamp(g.last)
                        : "No requests yet"}
                    </small>
                    {!g.revoked && (
                      <div className="wb-row">
                        <small>Issued {stamp(g.created)}</small>
                        <button
                          disabled={clients.busy}
                          onClick={async () => {
                            if (
                              window.confirm(
                                "Immediately revoke access for " + g.name + "?",
                              )
                            ) {
                              await clients.post({ op: "revoke", id: g.id });
                              clear();
                            }
                          }}
                        >
                          Revoke
                        </button>
                      </div>
                    )}
                  </article>
                ))}
                {!grants.length && (
                  <div className="wb-empty">
                    <PlugZap />
                    <b>Connect your first app</b>
                    <p>
                      Issue one key per permission so you can disconnect clients
                      individually.
                    </p>
                    <button onClick={() => change("Integration guide")}>
                      View code samples
                    </button>
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </Frame>
  );
}
