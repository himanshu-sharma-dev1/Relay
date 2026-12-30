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
import { apps as clientApps, type Kind as AppKind } from "../examples/contract";
import { stamp } from "../api";
import { Frame, Tabs, type Registry } from "../workbench/shared";
import { useData, type PageProps } from "../operations/shared";
import { call, type Connections } from "./data";
import ConnectApp from "./ConnectApp";
import Guide from "./Guide";
import Applications from "./Applications";
import Tester from "./Tester";
import Requests from "./Requests";
import { focus, readScope, requestUrl, type Scope } from "./outcomes";
import ExternalTraces from "./ExternalTraces";
import "./client.css";

const modes = [
  "Clients",
  "Connect app",
  "Client requests",
  "App traces",
  "Request tester",
  "Integration guide",
] as const;
export default function Developer({ desk }: PageProps) {
  const source = desk.entry?.match(/^(requests|spans)-(\d+)$/);
  const [scoped, restrict] = useState(source?.[2]);
  const [requestId, setRequest] = useState(
    desk.entry?.match(/^invocation-(\d+)$/)?.[1],
  );
  const [scope, setScope] = useState(() => readScope(desk.entry));
  function setWindow(next: Scope) {
    setScope(next);
    if (!scoped && !requestId) desk.remember(focus(next));
  }
  const clients = useData<Connections>(
      requestId
        ? "developer?invocation=" + requestId
        : scoped
          ? "developer?grant=" + scoped
          : requestUrl(scope),
      desk,
    ),
    registry = useData<Registry>("registry", desk);
  const [revoked, showRevoked] = useState(false);
  const [mode, change] = useState<(typeof modes)[number]>(
    requestId ||
      desk.entry?.startsWith("outcomes") ||
      desk.entry === "requests" ||
      source?.[1] === "requests"
      ? "Client requests"
      : desk.entry === "spans" || source?.[1] === "spans"
        ? "App traces"
        : desk.entry === "tester"
          ? "Request tester"
          : desk.entry?.startsWith("guide")
            ? "Integration guide"
            : desk.entry === "connect" ||
                desk.entry?.startsWith("source-") ||
                desk.entry?.startsWith("checks-")
              ? "Connect app"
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
  const [app, setApp] = useState(
      Number(desk.entry?.match(/^checks-(\d+)/)?.[1] ?? 0),
    ),
    [query, search] = useState("");
  const apps = clients.data?.applications ?? [];
  const current = apps.find((a) => a.id === app);
  const group = grants.filter(
    (g) =>
      (!app || g.application === app) &&
      [g.name, g.agent, g.id]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const retired = group.filter((g) => g.revoked).length;
  const requests = clients.data?.requests ?? [];
  const [reader, link] = useState<AppKind | "">("");
  const target = kind === "invoke" && app ? reader : "";
  const candidates =
    registry.data?.agents
      .filter((a) =>
        target
          ? a.project === (target === "support" ? "assistant" : target)
          : a.project !== "devops",
      )
      .flatMap((a) =>
        a.versions.filter(
          (v) =>
            v.id === a.published &&
            (target !== "support" ||
              (v.fields.includes("team") && v.tools.includes("knowledge"))) &&
            (target !== "devops" || v.tools.length === 0),
        ),
      ) ?? [];
  const selected = candidates.find((a) => a.id === agent) ?? candidates[0];
  function clear() {
    setKey(undefined);
    reveal(false);
    say("");
  }
  function navigate(tab: typeof mode, client?: string) {
    clear();
    restrict(client);
    setRequest(undefined);
    setScope(readScope());
    change(tab);
    const target = {
      Clients: "",
      "Connect app": app ? "checks-" + app : "connect",
      "App traces": "spans",
      "Client requests": "requests",
      "Request tester": "tester",
      "Integration guide": "guide",
    }[tab];
    desk.remember(client ? target + "-" + client : target);
  }
  async function issue() {
    const created = await clients.post<{ secret: string }>({
      op: "issue",
      application: app || null,
      kind,
      name,
      target,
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
      loading={!clients.data || !registry.data}
      retry={() => desk.load()}
      recovery={
        (scoped || requestId || scope.application || scope.days) && (
          <button onClick={() => navigate("Clients")}>Show all clients</button>
        )
      }
      category="Connect / Local API"
      title="Developer hub"
      description="Compare output with trusted data, send traces or call a published agent from your app."
      error={clients.error || registry.error}
      busy={clients.busy || clients.refreshing || registry.refreshing}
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
        <div className="wb-row dev-navigation">
          <select
            aria-label="Developer section"
            value={mode}
            onChange={(e) => navigate(e.target.value as typeof mode)}
          >
            {modes.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <Tabs
            tabs={modes}
            value={mode}
            onChange={(value) => navigate(value)}
          />
          <small>
            {grants.filter((k) => k.enabled).length} active keys ·{" "}
            {requests.length} recent requests · {traces.length} recent app
            traces
          </small>
        </div>
        {requestId && (
          <div className="wb-row wb-indent">
            <b>Linked API request #{requestId}</b>
            <button onClick={() => navigate("Client requests")}>
              Show all requests
            </button>
          </div>
        )}
        {scoped && (
          <div className="wb-row wb-indent">
            <b>
              Client #{scoped} ·{" "}
              {grants.find((g) => g.id === Number(scoped))?.name}
            </b>
            <button onClick={() => navigate(mode)}>Show all clients</button>
          </div>
        )}
        {mode === "Connect app" ? (
          <ConnectApp
            desk={desk}
            apps={apps}
            grants={grants}
            initial={app}
            pending={clients.busy}
            save={clients.post}
            onSelect={setApp}
            openClients={(id) => {
              setApp(id);
              link("");
              select("invoke");
              pick(undefined);
              search("");
              navigate("Clients");
            }}
          />
        ) : mode === "Integration guide" ? (
          <Guide
            initial={desk.entry?.slice(6)}
            remember={(id) => desk.remember("guide-" + id)}
          />
        ) : mode === "Request tester" ? (
          <Tester examples={desk.box?.examples} refresh={() => desk.load()} />
        ) : mode === "Client requests" ? (
          <Requests
            desk={desk}
            items={requests}
            apps={apps}
            total={clients.data?.request_count ?? 0}
            scoped={!!(scoped || requestId)}
            scope={scope}
            change={setWindow}
            guide={() => navigate("Integration guide")}
          />
        ) : mode === "App traces" ? (
          <ExternalTraces
            desk={desk}
            records={traces}
            guide={() => navigate("Integration guide")}
          />
        ) : (
          <>
            {!key && (
              <Applications
                desk={desk}
                apps={apps}
                current={app}
                outcomes={() => {
                  navigate("Client requests");
                  setWindow({
                    ...readScope(),
                    application: app ? String(app) : "",
                  });
                }}
                setCurrent={(n) => {
                  setApp(n);
                  link("");
                  pick(undefined);
                }}
                clients={grants}
                busy={clients.busy}
                save={clients.post}
              />
            )}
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
                    <code>
                      {kind === "invoke"
                        ? "RELAY_CLIENT_KEY"
                        : "RELAY_TRACE_KEY"}{" "}
                      ·{" "}
                      {current
                        ? current.name + " / " + current.environment
                        : "Unassigned"}
                    </code>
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
                      {kind === "ingest" && (
                        <button
                          onClick={async () => {
                            try {
                              const result = await call("traces", key, {
                                name: "Connectivity check · synthetic",
                                trace_id: crypto.randomUUID(),
                                ms: 2,
                                spans: [
                                  {
                                    name: "Example round trip",
                                    kind: "check",
                                    ms: 2,
                                  },
                                ],
                              });
                              say(
                                "Connectivity check stored · trace #" +
                                  result.id,
                              );
                              await desk.load();
                            } catch {
                              say("Ping was not accepted. Check access.");
                            }
                          }}
                        >
                          Send trace ping
                        </button>
                      )}
                      <button className="primary" onClick={clear}>
                        <Check />
                        Done
                      </button>
                    </div>
                    {message && <div role="status">{message}</div>}
                  </>
                ) : (
                  <>
                    <small>
                      {current
                        ? current.name + " · " + current.environment
                        : "Unassigned key · register or select an application to group requests."}
                    </small>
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
                    {kind === "invoke" &&
                      app > 0 &&
                      !!clients.data?.readers?.length && (
                        <label>
                          Return destination
                          <select
                            value={target}
                            onChange={(e) => {
                              link(e.target.value as AppKind | "");
                              pick(undefined);
                            }}
                          >
                            <option value="">Request receipt only</option>
                            {clients.data.readers.map((t) => (
                              <option key={t} value={t}>
                                {clientApps[t].name} · local reader
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    {target && (
                      <p>
                        This key requires an exact source ID and version from
                        the {clientApps[target].short} app. The request is
                        retained for review. Collection needs human approval.
                      </p>
                    )}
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
                            {desk.box?.examples
                              ? "Practice uses scripted responses. "
                              : "Each new input goes to Gemini with this version’s instructions and attached sources. "}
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
                          {target === "support"
                            ? "Publish a support assistant with a team field and a knowledge document."
                            : target === "devops"
                              ? "Publish a build agent without tools. This app supplies the evidence."
                              : target
                                ? "Publish a matching agent in Agent studio first."
                                : "Publish a text-based agent in Agent studio first. GitHub build access stays in the private console."}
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
                <div className="wb-row">
                  <h3>Client activity</h3>
                  {!!retired && (
                    <label className="wb-check">
                      <input
                        type="checkbox"
                        checked={revoked}
                        onChange={(e) => showRevoked(e.target.checked)}
                      />
                      Show revoked ({retired})
                    </label>
                  )}
                </div>
                {!!grants.length && (
                  <input
                    type="search"
                    aria-label="Search clients"
                    placeholder="Search by name, agent or key ID"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                )}
                {!!grants.length && !group.length && (
                  <p>
                    No clients match this selection. Try another application or
                    create its first key.
                  </p>
                )}
                {!!grants.length && (
                  <div className="wb-row start">
                    <button onClick={() => navigate("Client requests")}>
                      Inspect requests · {requests.length}
                    </button>
                    <button onClick={() => navigate("App traces")}>
                      Inspect traces · {traces.length}
                    </button>
                  </div>
                )}
                {retired > 0 && retired === group.length && !revoked && (
                  <div className="wb-indent">
                    <b>No active client keys</b>
                    <p>
                      Previous requests and traces are still available. Create a
                      key when you’re ready to connect an app.
                    </p>
                    <button onClick={() => navigate("Integration guide")}>
                      View examples
                    </button>
                  </div>
                )}
                {group
                  .filter((g) => revoked || !g.revoked)
                  .map((g) => (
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
                        {g.agent
                          ? g.agent + " · v" + g.version
                          : g.kind === "check"
                            ? "Data checks"
                            : "Trace intake"}{" "}
                        ·{" "}
                        {g.last
                          ? "Last used " + stamp(g.last)
                          : "No requests yet"}
                      </small>
                      <small>
                        {g.application
                          ? apps.find((a) => a.id === g.application)?.name +
                            " · " +
                            apps.find((a) => a.id === g.application)
                              ?.environment
                          : "Unassigned"}{" "}
                        · #{g.id}
                      </small>
                      {g.target && (
                        <small>
                          Reviewed returns · {clientApps[g.target].name}
                        </small>
                      )}
                      {!g.application && !!apps.length && (
                        <label>
                          Link key to application
                          <select
                            value=""
                            disabled={clients.busy}
                            onChange={async (e) => {
                              const id = +e.target.value;
                              if (
                                id &&
                                window.confirm(
                                  "Permanently link this key and its previous records to this application?",
                                )
                              )
                                await clients.post({
                                  op: "assign",
                                  id: g.id,
                                  application: id,
                                });
                            }}
                          >
                            <option value="">Choose app…</option>
                            {apps.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} · {a.environment}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {!!g.records && (
                        <button
                          onClick={() => {
                            if (g.kind === "check") {
                              setApp(g.application ?? 0);
                              navigate("Connect app");
                              desk.remember("checks-" + g.application);
                              return;
                            }
                            navigate(
                              g.kind === "invoke"
                                ? "Client requests"
                                : "App traces",
                              String(g.id),
                            );
                          }}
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
                        <div className="wb-row">
                          <small>Issued {stamp(g.created)}</small>
                          <button
                            disabled={clients.busy}
                            onClick={async () => {
                              if (
                                window.confirm(
                                  "Immediately revoke access for " +
                                    g.name +
                                    "?",
                                )
                              ) {
                                await clients.post({ op: "revoke", id: g.id });
                                showRevoked(true);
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
                    <button onClick={() => navigate("Integration guide")}>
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
