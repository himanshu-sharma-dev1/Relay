import { useState } from "react";
import { Clock, Globe, Play, ScanSearch, ShieldCheck } from "lucide-react";
import { stamp } from "../api";
import { intakeWorkflow } from "../developer/n8n";
import { saveFile } from "../workbench/shared";
import { type PageProps, useData } from "../operations/shared";
import {
  type Definition,
  type Library,
  type Plan,
  type Run,
  initialInput,
} from "./model";
type Props = PageProps & {
  graph: Definition;
  lib: Library;
  triggers: boolean;
  post: ReturnType<typeof useData<Library>>["post"];
  busy: boolean;
  open: (id: number) => void;
};
export default function Launch({
  graph,
  lib,
  triggers,
  post,
  busy,
  open,
  desk,
}: Props) {
  const kind = graph.nodes[0].kind;
  const [source, change] = useState(
    graph.name === "Invoice guard"
      ? {
          ...initialInput,
          text: "Invoice INV-42\nCurrency USD\nSubtotal 215.00\nTax 10.00\nTotal 275.00",
        }
      : initialInput,
  );
  const [event, select] = useState(""),
    [plan, inspect] = useState<Plan>(),
    [key, request] = useState<string>(),
    [token, secret] = useState(""),
    [message, say] = useState(""),
    [health, show] = useState<{ n8n: boolean; crm: boolean }>();
  const input =
    kind === "fielddesk"
      ? { event }
      : kind === "incident"
        ? { event: +event }
        : source;
  const body = { edition: graph.id, input };
  function reset() {
    inspect(undefined);
    request(undefined);
  }
  async function preview() {
    const result = await post<Plan>({ ...body, op: "preview" }, false);
    if (result) {
      inspect(result);
      request(crypto.randomUUID());
    }
  }
  async function launch() {
    const result = await post<Run>({
      ...body,
      op: "start",
      signature: plan?.signature,
      key,
    });
    if (result) open(result.id);
  }
  const fields =
    kind === "fielddesk" || kind === "incident" ? (
      <>
        <label>
          {kind === "fielddesk" ? "Saved request" : "Recorded incident"}
          <select
            value={event}
            onChange={(e) => {
              select(e.target.value);
              reset();
            }}
          >
            <option value="">Choose an event…</option>
            {kind === "fielddesk"
              ? lib.fielddesk.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.id} · {f.project}
                  </option>
                ))
              : lib.incidents.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.external_id}
                  </option>
                ))}
          </select>
        </label>
        <button
          onClick={() => desk.go(kind === "incident" ? "inbox" : "fielddesk")}
        >
          Inspect sources
        </button>
      </>
    ) : (
      <>
        <label>
          Request
          <textarea
            rows={4}
            value={source.text}
            maxLength={6000}
            onChange={(e) => {
              change({ ...source, text: e.target.value });
              reset();
            }}
          />
        </label>
        <div className="wb-two">
          <label>
            Sample parcel
            <input
              value={source.reference}
              onChange={(e) => {
                change({ ...source, reference: e.target.value });
                reset();
              }}
            />
          </label>
          <label>
            Priority
            <select
              value={source.priority}
              onChange={(e) => {
                change({ ...source, priority: e.target.value });
                reset();
              }}
            >
              {["low", "normal", "high", "urgent"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </div>
      </>
    );
  const listing = (
    <div className="wb-stack">
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <h3>Active triggers</h3>
          <button
            disabled={busy}
            onClick={async () => {
              const r = await post<{ queued: number[] }>({ op: "tick" });
              if (r) say(r.queued.length + " scheduled requests queued.");
            }}
          >
            <Clock />
            Queue due
          </button>
        </div>
        <p>
          Webhook events and due slots wait in Runs. The local scheduler
          advances on Queue due or the queue_workflows command.
        </p>
        {lib.triggers.length === 0 && (
          <p>
            No active triggers. Save a webhook or schedule version to create
            one.
          </p>
        )}
        {lib.triggers.map((t) => (
          <div key={t.id} className="wb-row">
            <div>
              <b>
                {t.edition__name} · v{t.edition__version}
              </b>
              <p>
                #{t.id} · {t.kind} {t.due && " · due " + stamp(t.due)}
              </p>
            </div>
            <button
              disabled={busy}
              onClick={async () => {
                if (await post({ op: "disable", trigger: t.id })) {
                  secret("");
                  say("Trigger disabled.");
                }
              }}
            >
              Disable #{t.id}
            </button>
          </div>
        ))}
        {message && <strong role="status">{message}</strong>}
      </section>
    </div>
  );
  if (triggers)
    return (
      <div className="wb-two">
        <section className="wb-card wb-stack">
          <h3>
            {graph.name} · v{graph.version}
          </h3>
          {kind === "schedule" ? (
            <>
              {fields}
              <small>
                One request every {graph.nodes[0].config.minutes} minutes while
                due slots are checked.
              </small>
            </>
          ) : kind === "webhook" ? (
            <>
              <b>Loopback intake</b>
              <p>
                Create a single-purpose token for this version. Only use it on a
                local server. Send an opaque request ID and the permitted
                fields.
              </p>
              <pre>
                {"POST " +
                  location.origin +
                  "/api/v1/workflows/intake\nAuthorization: Bearer <server token>\nContent-Type: application/json\n\n" +
                  JSON.stringify(
                    { request_id: "event-42", input: initialInput },
                    null,
                    2,
                  )}
              </pre>
              <button
                onClick={() =>
                  saveFile("relay-n8n-intake", intakeWorkflow(initialInput))
                }
              >
                Download n8n intake
              </button>
              <small>
                Import the manual workflow in a local n8n instance. Set Header
                Auth to Authorization with value Bearer and this workflow's
                token, separated by a space. Only the fictional parcel example
                is included. Each execution queues a request. Continue it from
                Runs.
              </small>
            </>
          ) : (
            <p>
              This version starts with {kind}. Select a webhook or schedule
              workflow to activate a trigger.
            </p>
          )}
          {["webhook", "schedule"].includes(kind) && (
            <button
              disabled={busy}
              onClick={async () => {
                const r = await post<{ secret?: string; id: number }>({
                  ...body,
                  op: "enable",
                });
                if (r) {
                  secret(r.secret || "");
                  say("Enabled trigger #" + r.id);
                }
              }}
            >
              {kind === "webhook" ? "Issue webhook token" : "Enable schedule"}
            </button>
          )}
          {token && (
            <>
              <p>Copy now. This token is shown once.</p>
              <input
                aria-label="New webhook token"
                readOnly
                value={token}
                onFocus={(e) => e.target.select()}
              />
              <button onClick={() => secret("")}>Hide token</button>
            </>
          )}
        </section>
        {listing}
      </div>
    );
  return (
    <div className="wb-two">
      <section className="wb-card wb-stack">
        <h3>
          {graph.name} · v{graph.version}
        </h3>
        <p>
          Inspect an input before saving it to this workspace. Only use data you
          are allowed to retain.
        </p>
        {fields}
        <button disabled={busy} onClick={preview}>
          <ScanSearch />
          Inspect workflow
        </button>
        {graph.nodes.some((n) => ["n8n", "http"].includes(n.kind)) && (
          <>
            <h3>
              <Globe />
              Local connection
            </h3>
            {lib.lab ? (
              <>
                <p>n8n · 127.0.0.1:5679 → CRM · 127.0.0.1:8766</p>
                <button
                  disabled={busy}
                  onClick={async () => show(await post({ op: "probe" }, false))}
                >
                  Check services
                </button>
                {health && (
                  <b>
                    n8n {health.n8n ? "reachable" : "unavailable"} · CRM{" "}
                    {health.crm ? "reachable" : "unavailable"}
                  </b>
                )}
              </>
            ) : (
              <p>
                This connection is disabled here. Open the isolated examples to
                send a synthetic job.
              </p>
            )}
          </>
        )}
      </section>
      <section className="wb-card wb-stack">
        <h3>
          <ShieldCheck />
          Execution plan
        </h3>
        {plan ? (
          <>
            <div className="wf-stats">
              <b>{plan.reads} reads</b>
              <b>Up to {plan.calls} calls</b>
              <b>{plan.reviews.length} reviews</b>
            </div>
            <p>
              Upper bounds for one pass across all branches. Agent input
              inspection can repeat reads. Each model step needs confirmation.
            </p>
            <strong>{plan.targets.join(" · ") || "Local result only"}</strong>
            <pre>{JSON.stringify(plan.source, null, 2)}</pre>
            <details>
              <summary>View step limits</summary>
              {plan.steps.map((p) => (
                <p key={p.key}>
                  {p.key} · {p.reads} reads · {p.calls} model calls
                </p>
              ))}
            </details>
            <p>
              {plan.budget.used} / {plan.budget.limit} daily reservations used
            </p>
            {plan.enabled ? (
              <button disabled={busy} className="primary" onClick={launch}>
                <Play />
                Start workflow
              </button>
            ) : (
              <p>Use the separate automation lab for this destination.</p>
            )}
          </>
        ) : (
          <>
            <p>
              Review the steps below, then inspect the input to see limits,
              review points and destinations.
            </p>
            {graph.nodes.map((n) => (
              <div className="wb-row" key={n.key}>
                <b>{n.title || n.key}</b>
                <small>{n.kind}</small>
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
