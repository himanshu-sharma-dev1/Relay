import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ClipboardCheck,
  Clock,
  RefreshCw,
  ShieldCheck,
  Workflow,
  X,
} from "lucide-react";
import { stamp } from "../api";
import {
  useData,
  openCase,
  RequestState,
  type PageProps,
} from "../operations/shared";
import Canvas from "./Canvas";
import { useInspector } from "./useInspector";
import {
  catalog,
  title,
  type Run,
  type Attempt,
  type Definition,
} from "./model";

const states: Record<string, string> = {
  ready: "Queued for an operator",
  waiting: "Waiting for the interval",
  review: "Approval needed",
  inspect: "Model input needs inspection",
  subflow: "Complete the linked pipeline",
  failed: "This step needs attention",
  pending: "Waiting for a receipt",
  unknown: "Receipt is uncertain",
  mismatch: "Receipt does not match",
  missing: "No receipt after the deadline",
  duplicate: "Conflicting jobs",
  done: "Workflow completed",
  verified: "CRM receipt verified",
  held: "Workflow held",
  cancelled: "Workflow cancelled",
};
type Preview = { signature: string; calls: number };
function Record({ attempt: a, desk }: { attempt: Attempt } & PageProps) {
  return (
    <article className="wb-stack wf-evidence">
      <div className="wb-row">
        <b>
          {catalog[a.kind][0]} · {a.status}
        </b>
        <small>
          {stamp(a.created)} · {a.ms ?? "—"} ms
        </small>
      </div>
      {a.trace && (
        <button onClick={() => desk.jump("traces", a.trace!)}>
          Open trace #{a.trace}
          <ArrowUpRight />
        </button>
      )}
      {a.pipeline && (
        <button onClick={() => desk.jump("pipelines", a.pipeline!)}>
          Open pipeline #{a.pipeline}
          <ArrowUpRight />
        </button>
      )}
      <pre>{JSON.stringify(a.output, null, 2)}</pre>
    </article>
  );
}
type Props = PageProps & {
  id: number;
  edit: (g: Definition) => void;
  back: () => void;
};
export default function RunPanel({ desk, id, edit, back }: Props) {
  const {
    data: r,
    post,
    error,
    busy,
    refreshing,
  } = useData<Run>("workflows?run=" + id, desk);
  const [prepared, set] = useState<Preview>(),
    [selected, pick] = useState<string>();
  const [show, inspect] = useState(false);
  const stepPanel = useInspector<HTMLElement>(pick);
  if (!r)
    return (
      <>
        <button onClick={back}>All runs</button>
        <RequestState
          title="workflow run"
          retry={() => desk.load()}
          error={error}
        />
      </>
    );
  const key = selected ?? r.cursor;
  const nodes = r.definition.nodes;
  const state = r.state;
  const step = nodes.find((n) => n.key === r.cursor)!;
  const pipeline = [...r.steps].reverse().find((s) => s.pipeline)?.pipeline;
  const check = [
    "pending",
    "unknown",
    "missing",
    "duplicate",
    "mismatch",
  ].includes(state);
  const completed = ["done", "verified", "held", "cancelled"].includes(state);
  const disabled = busy || refreshing;
  const today = Date.now();
  const expired = r.expires && +new Date(r.expires) < today;
  const details = r.steps.filter((s) => s.node === key).reverse();
  const preview = { ...prepared, signature: undefined };
  async function act(op: string) {
    const body = {
      op,
      run: id,
      version: r!.version,
      signature:
        op === "generate" ? prepared?.signature : r!.proposal.signature,
    };
    if (op === "inspect") {
      set(await post<Preview>(body, false));
      return;
    }
    if (await post<Run>(body)) {
      pick(undefined);
      set(undefined);
    }
  }
  const button = (op: string, label: string, primary = false) => (
    <button
      className={primary ? "primary" : ""}
      disabled={disabled}
      onClick={() => act(op)}
    >
      {label}
    </button>
  );
  return (
    <div className="wb-stack">
      <div className="wb-row">
        <button onClick={back}>
          <ChevronLeft />
          All runs
        </button>
        <div className="wb-row">
          <button disabled={disabled} onClick={() => desk.load()}>
            <RefreshCw />
            Refresh run
          </button>
          <button onClick={() => edit(r.definition)}>
            <Workflow />
            Open v{r.revision} in editor
          </button>
        </div>
      </div>
      {error && <div role="alert">{error}</div>}
      <section className={"wb-card wb-stack wf-run " + state}>
        <div className="wb-row">
          <div>
            <small>
              Run #{id} · {r.name} · v{r.revision}
            </small>
            <h3>{states[state] || state}</h3>
          </div>
          <code>{r.correlation}</code>
        </div>
        <p>
          At {title(step)} · Last updated {stamp(r.updated)} · Request {r.key}
        </p>
        {state === "ready" && (
          <>
            <pre>{JSON.stringify(r.source, null, 2)}</pre>
            <p>
              Only reads and routing can proceed automatically. Model calls and
              delivery both require a separate decision.
            </p>
          </>
        )}
        {state === "waiting" && (
          <b>
            <Clock /> Resume from {stamp(r.wake!)}
          </b>
        )}
        {state === "review" && (
          <div className="wb-stack">
            <b>{r.proposal.action}</b>
            <p>
              {r.proposal.reviewer} ·{" "}
              {expired ? "Expired" : "Expires " + stamp(r.expires!)}
            </p>
            <div className="wb-two">
              <div>
                <small>Original request</small>
                <pre>{JSON.stringify(r.source, null, 2)}</pre>
              </div>
              <div>
                <small>Proposed change</small>
                <pre>{JSON.stringify(r.proposal.target, null, 2)}</pre>
              </div>
            </div>
            {r.steps
              .filter((s) => s.trace)
              .slice(-1)
              .map((a) => (
                <Record key={a.id} attempt={a} desk={desk} />
              ))}
            {r.proposal.target && "enquiry_id" in r.proposal.target && (
              <p>
                Approval sends one synthetic request to n8n on port 5679, then
                checks the CRM on 8766. Your source text stays in Relay.
              </p>
            )}
          </div>
        )}
        {state === "inspect" && (
          <>
            <p>
              Inspect the exact text and evidence first. Relay saves the input
              with the resulting trace.
            </p>
            {prepared && (
              <>
                <strong>Up to {prepared.calls} calls</strong>
                <pre>{JSON.stringify(preview, null, 2)}</pre>
              </>
            )}
          </>
        )}
        {check && (
          <p>
            Rechecking reads the current destination. This never resends the
            webhook.
          </p>
        )}
        {state === "verified" && (
          <p>
            <ShieldCheck /> Matching job, branch and owner confirmed by an
            independent CRM read.
          </p>
        )}
        {state === "held" && (
          <p>
            This route stopped without a verified delivery. Choose a recorded
            step below to see the evidence.
          </p>
        )}
        <div className="wb-row start">
          {state === "ready" && button("advance", "Start queued run", true)}
          {state === "waiting" && button("advance", "Resume after wait", true)}
          {state === "review" &&
            (!expired ? (
              <>
                {button("approve", "Approve step", true)}
                {button("reject", "Decline step")}
              </>
            ) : (
              button("renew", "Refresh proposal", true)
            ))}
          {state === "inspect" && (
            <>
              {button("inspect", "Inspect step input", !prepared)}
              {prepared &&
                button(
                  "generate",
                  step.kind === "pipeline"
                    ? "Create linked pipeline"
                    : "Run model step",
                  true,
                )}
            </>
          )}
          {state === "subflow" && (
            <>
              {pipeline && (
                <button onClick={() => desk.jump("pipelines", pipeline)}>
                  Open pipeline #{pipeline}
                </button>
              )}
              {button("collect", "Collect pipeline result", true)}
            </>
          )}
          {state === "failed" && button("retry", "Retry step", true)}
          {check && button("recheck", "Recheck receipt", true)}
          {r.incident && (
            <button onClick={() => openCase(desk, r.correlation, r.incident!)}>
              Open handoff <ArrowUpRight />
            </button>
          )}
          {!completed && !check && (
            <button disabled={disabled} onClick={() => act("cancel")}>
              <X />
              Cancel run
            </button>
          )}
        </div>
      </section>
      <div className="wf-grid" ref={stepPanel.canvas}>
        <section className="wb-card wb-stack">
          <div className="wb-row">
            <h3>Execution path</h3>
            <button aria-pressed={show} onClick={() => inspect(!show)}>
              {show ? "Show steps" : "Show canvas"}
            </button>
          </div>
          {show ? (
            <Canvas
              nodes={nodes}
              selected={key}
              pick={stepPanel.inspect}
              run={r}
            />
          ) : (
            <div className="wb-list">
              {r.steps.length === 0 && (
                <p>No attempts yet. The input is waiting for review.</p>
              )}
              {r.steps.map((a, i) => (
                <button
                  key={a.id}
                  aria-pressed={key === a.node}
                  onClick={() => stepPanel.inspect(a.node)}
                >
                  <span>
                    {a.status === "complete" ? <Check /> : <Clock />} {i + 1}.{" "}
                    {title(nodes.find((n) => n.key === a.node)!)}
                    <small>
                      {a.action} · {a.status}
                    </small>
                  </span>
                  <small>{a.ms ?? "—"} ms</small>
                </button>
              ))}
            </div>
          )}
        </section>
        <aside className="wb-card wb-stack" ref={stepPanel.pane} tabIndex={-1}>
          <button className="wf-back" onClick={stepPanel.back}>
            Back to steps
          </button>
          <h3>
            <ClipboardCheck /> Step evidence · {key}
          </h3>
          {!details.length && <p>This step has not run.</p>}
          {details.map((a) => (
            <Record key={a.id} attempt={a} desk={desk} />
          ))}
        </aside>
      </div>
    </div>
  );
}
