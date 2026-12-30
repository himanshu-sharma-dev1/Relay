import { useState } from "react";
import {
  ArrowUpRight,
  Braces,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Play,
  Radio,
  ShieldCheck,
  WandSparkles,
} from "lucide-react";
import { call, opBody, type Application, type Access } from "./data";
import type { Desk } from "../useInbox";
import {
  checkWorkflow,
  connectSample,
  languages,
  type DataCheck,
  type Language,
  type Permission,
} from "./checks";
import CheckHistory, { FieldVerdicts } from "./CheckHistory";
import ServiceChecks, { SourceChoices, type Service } from "./ServiceChecks";
import PreviewCheck from "./PreviewCheck";
import { downloadStarter } from "./StarterKit";
import "./connect.css";

type Issued = { secret: string; id: number; application: number };
type Props = {
  desk: Desk;
  apps: Application[];
  grants: Access[];
  initial: number;
  pending: boolean;
  save: <T>(body: object) => Promise<T | undefined>;
  onSelect: (id: number) => void;
  openClients: (id: number) => void;
};
function CopyText({ value, label }: { value: string; label: string }) {
  const [status, say] = useState("");
  return (
    <>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            say("Copied");
            setTimeout(() => say(""), 2200);
          } catch {
            say("Select and copy manually");
          }
        }}
      >
        {status === "Copied" ? <Check /> : <Copy />}
        {status || label}
      </button>
    </>
  );
}

function AppSnippet({ kind, app }: { kind: Permission; app: number }) {
  const [message, say] = useState("");
  const [language, pick] = useState<Language>("Python");
  const env = kind === "check" ? "RELAY_CHECK_KEY" : "RELAY_TRACE_KEY";
  const code = connectSample(kind, language);
  const kit =
    language === "Python"
      ? "python"
      : language === "Node.js"
        ? "node"
        : undefined;
  const download = () => {
    const a = document.createElement("a");
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(checkWorkflow(kind), null, 2)], {
        type: "application/json",
      }),
    );
    a.href = url;
    a.download = "relay-" + kind + "-workflow.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  return (
    <section className="wb-card wb-stack dc-code">
      <div className="wb-row">
        <h3>
          <Braces /> Run in your app
        </h3>
        <small>Same machine · No model required</small>
      </div>
      <div className="dc-tabs">
        {languages.map((l) => (
          <button key={l} aria-pressed={l === language} onClick={() => pick(l)}>
            {l}
          </button>
        ))}
      </div>
      {language === "n8n" ? (
        <>
          <p>
            Import this inactive workflow into local n8n on the same host. Add
            Header Auth to the HTTP node. Use <code>Authorization</code> with{" "}
            <code>Bearer &lt;your Relay key&gt;</code>. Run it manually.
          </p>
          <button disabled={!app} onClick={download}>
            <Download /> Download n8n workflow
          </button>
        </>
      ) : (
        <>
          <p>
            Set <code>{env}</code> on your backend.{" "}
            {language === "Node.js"
              ? "Run as an .mjs file on Node 22+."
              : language === "Python"
                ? "Uses the Python standard library."
                : "Run in a shell with curl."}{" "}
            Replace the sample with your data and choose a unique ID for each
            new input.
          </p>
          <pre tabIndex={0} aria-label="Server example">
            {code}
          </pre>
          <div className="wb-row">
            <CopyText key={language} value={code} label="Copy example" />
            {kit && !!app && (
              <button
                onClick={async () => {
                  say("");
                  try {
                    await downloadStarter(app, kit);
                  } catch (e) {
                    say(e instanceof Error ? e.message : "Download failed.");
                  }
                }}
              >
                <Download /> {language} starter
              </button>
            )}
          </div>
          {message && <p role="alert">{message}</p>}
        </>
      )}
      <small>
        Keep credentials on your server. The examples and starter downloads
        contain no keys.
      </small>
    </section>
  );
}

export default function ConnectApp({
  desk,
  apps,
  grants,
  initial,
  save,
  pending,
  openClients,
  onSelect,
}: Props) {
  const [service, pickService] = useState<Service | undefined>(
    desk.entry === "source-shopify"
      ? "shopify"
      : desk.entry === "source-huggingface"
        ? "huggingface"
        : undefined,
  );
  function openService(next?: Service) {
    pickService(next);
    desk.remember(next ? "source-" + next : "connect");
  }
  const [kind, permission] = useState<Permission>("check");
  const [app, select] = useState(initial);
  const [name, type] = useState("");
  const [env, setEnv] = useState("development");
  const [issued, issue] = useState<Issued>();
  const [reveal, unmask] = useState(false);
  const [test, answer] = useState<DataCheck>();
  const [trace, link] = useState<number>();
  const [busy, wait] = useState(false),
    [error, warn] = useState("");
  const [focus, show] = useState<number | undefined>(
    Number(desk.entry?.match(/^checks-\d+-(\d+)$/)?.[1]) || undefined,
  );
  const picked = apps.find((a) => a.id === app);
  const recent = apps
    .filter((a) => a.last_check)
    .sort((a, b) => (b.last_check ?? 0) - (a.last_check ?? 0))[0];
  const active = grants.filter(
    (g) => g.application === app && g.enabled && g.kind === kind,
  );
  const checking = kind === "check";
  function reset() {
    issue(undefined);
    unmask(false);
    answer(undefined);
    link(undefined);
    warn("");
  }
  function choose(id: number) {
    reset();
    select(id);
    onSelect(id);
    show(undefined);
    desk.remember(id ? "checks-" + id : "connect");
  }
  async function create() {
    const r = await save<Issued>({
      op: "connect",
      kind,
      ...(app ? { application: app } : { name: name.trim(), environment: env }),
    });
    if (r) {
      choose(r.application);
      type("");
      issue(r);
    }
  }
  async function send() {
    if (!issued) return;
    wait(true);
    warn("");
    try {
      if (checking) {
        const result: DataCheck = await call(
          "check",
          issued.secret,
          opBody("check"),
        );
        answer(result);
        show(result.id);
        desk.remember("checks-" + app + "-" + result.id);
      } else {
        const result = await call("traces", issued.secret, opBody("traces"));
        link(result.id);
      }
      await desk.load();
    } catch (e) {
      warn(e instanceof Error ? e.message : "Could not connect.");
    } finally {
      wait(false);
    }
  }
  const locked = busy || pending;
  const firstLook = checking && !app;
  const history =
    picked && checking ? (
      <CheckHistory
        key={app}
        desk={desk}
        app={app}
        latest={focus}
        title={picked.name + " · " + picked.environment}
      />
    ) : null;
  const showResultsFirst = !!(picked?.last_check && !issued);

  if (service)
    return (
      <ServiceChecks
        key={service}
        service={service}
        practice={!!desk.box?.examples}
        open={openService}
      />
    );

  return (
    <div className="wb-stack dc-connect">
      <div className="dc-modes">
        <button
          disabled={locked}
          aria-pressed={checking}
          onClick={() => {
            if (!checking) {
              reset();
              permission("check");
            }
          }}
        >
          <ShieldCheck />
          <span>
            <b>Data checks</b>
            <small>Compare output to trusted fields</small>
          </span>
        </button>
        <button
          disabled={locked}
          aria-pressed={!checking}
          onClick={() => {
            if (checking) {
              reset();
              permission("ingest");
            }
          }}
        >
          <Radio />
          <span>
            <b>Send traces</b>
            <small>Watch the steps in your own code</small>
          </span>
        </button>
        <button disabled={locked} onClick={() => openClients(app)}>
          <WandSparkles />
          <span>
            <b>
              Call an agent <ArrowUpRight />
            </b>
            <small>Use a version published in Relay</small>
          </span>
        </button>
      </div>
      {firstLook && <SourceChoices open={openService} />}
      {showResultsFirst && history}
      <div className="dc-layout">
        {firstLook && <PreviewCheck />}
        <section className="wb-card wb-stack">
          <div className="wb-row">
            <h3>Connect your app</h3>
            <code>Local API</code>
          </div>
          <label>
            Application
            <select
              aria-label="Choose a registered app"
              value={app}
              onChange={(e) => choose(+e.target.value)}
              disabled={locked || !!issued}
            >
              <option value={0}>Register a new app</option>
              {!!app && !picked && (
                <option value={app}>
                  {issued ? "Connecting…" : "Unavailable app · choose another"}
                </option>
              )}
              {apps.map((a) => (
                <option value={a.id} key={a.id}>
                  {a.name} · {a.environment}
                </option>
              ))}
            </select>
          </label>
          {!app && checking && recent && (
            <button onClick={() => choose(recent.id)} disabled={locked}>
              Latest check · {recent.name} · {recent.environment}
              <ArrowUpRight />
            </button>
          )}
          {!app && (
            <div className="dc-register">
              <label>
                App name
                <input
                  maxLength={70}
                  autoComplete="off"
                  placeholder="e.g. FlightDesk"
                  value={name}
                  onChange={(e) => type(e.target.value)}
                />
              </label>
              <label>
                Environment
                <select value={env} onChange={(e) => setEnv(e.target.value)}>
                  {["development", "test", "staging", "production"].map((e) => (
                    <option key={e}>{e}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {!issued ? (
            <>
              <p>
                {checking
                  ? "Compare source facts to your AI output as JSON. Relay stores field names and verdicts without retaining submitted values."
                  : "Send timing spans and usage without sending your prompts. Use generic operation names."}
              </p>
              {!!active.length && (
                <p>
                  {active.length} active {checking ? "check" : "trace"}{" "}
                  {active.length === 1 ? "key" : "keys"} for {picked?.name}.
                  Creating a new key leaves existing ones active.
                </p>
              )}
              <button
                className="primary"
                disabled={
                  locked || (!app && !name.trim()) || (!!app && !picked)
                }
                onClick={create}
              >
                <KeyRound />
                {app
                  ? active.length
                    ? "Create another"
                    : "Create"
                  : "Register & create"}{" "}
                {checking ? "check" : "trace"} key
              </button>
              {!!app && (
                <button onClick={() => openClients(app)}>
                  Manage keys <ArrowUpRight />
                </button>
              )}
            </>
          ) : (
            <>
              <div className="wb-row">
                <b>Save this key now</b>
                <small>
                  Key #{issued.id} · {checking ? "Checks only" : "Traces only"}
                </small>
              </div>
              <div className="dc-key">
                <input
                  readOnly
                  autoComplete="off"
                  aria-label="One-time client key"
                  type={reveal ? "text" : "password"}
                  value={issued.secret}
                />
                <button
                  aria-label={reveal ? "Hide key" : "Show key"}
                  onClick={() => unmask(!reveal)}
                >
                  {reveal ? <EyeOff /> : <Eye />}
                </button>
                <CopyText value={issued.secret} label="Copy key" />
              </div>
              <p>
                This is the only time the key is available. Save it before
                switching views. You can revoke it in Clients.
              </p>
              <div className="wb-row start">
                <button className="primary" disabled={locked} onClick={send}>
                  <Play />
                  {busy
                    ? "Sending…"
                    : checking
                      ? "Send test check"
                      : "Send test trace"}
                </button>
                <button onClick={reset} disabled={locked}>
                  Done with key
                </button>
              </div>
              {error && <p role="alert">{error}</p>}
              {test ? (
                <div role="status">
                  <FieldVerdicts row={test} />
                </div>
              ) : trace ? (
                <button onClick={() => desk.jump("traces", "live-" + trace)}>
                  Open trace #{trace} <ArrowUpRight />
                </button>
              ) : (
                <p>
                  {checking
                    ? "Try a fictional booking. The answer changes a seat, omits a cabin and invents an upgrade."
                    : "Try an example timing span. No prompts or inference."}
                </p>
              )}
            </>
          )}
        </section>
        {!firstLook && <AppSnippet key={kind} kind={kind} app={app} />}
      </div>
      {!showResultsFirst && history}
      {picked && !checking && (
        <button onClick={() => desk.jump("traces", "app-" + app)}>
          Watch traces for {picked.name} <ArrowUpRight />
        </button>
      )}
    </div>
  );
}
