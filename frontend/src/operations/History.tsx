import { lazy, Suspense } from "react";
import { useState } from "react";
import { History, Download, ShieldCheck, ArrowUpRight } from "lucide-react";
import { stamp, title } from "../api";
import {
  CaseLink,
  useData,
  Page,
  SearchBox,
  csvDownload,
  openCase,
  type PageProps,
} from "./shared";

type Event = {
  screen?:
    "team" | "pipelines" | "traces" | "experiments" | "approvals" | "flows";
  focus?: string | number;
  actor: string;
  action: string;
  created_at: string;
  key?: string;
  enquiry_id?: number;
};
type Plan = {
  id: number;
  enquiry: number;
  key: string;
  state: string;
  revision: number;
  owner: string;
  target: string;
  created: string;
  expires: string;
  author: string;
  reviewer: string;
  reason: string;
};

export function ActivityLog({ desk }: PageProps) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(
    desk.entry &&
      [
        "access",
        "returns",
        "workflows",
        "experiments",
        "runs",
        "pipelines",
        "operations",
      ].includes(desk.entry)
      ? desk.entry
      : "",
  );
  const { data, error } = useData<{ items: Event[]; total: number }>(
    "activity?q=" + encodeURIComponent(query) + "&group=" + group,
    desk,
  );
  function download() {
    if (data)
      csvDownload("relay-activity", [
        ["UTC", "Actor", "Reference", "Action"],
        ...data.items.map((v) => [
          v.created_at,
          v.actor,
          v.key || (v.screen ? v.screen + " " + v.focus : ""),
          v.action,
        ]),
      ]);
  }
  return (
    <Page
      desk={desk}
      title="Activity log"
      subtitle={
        data &&
        "Showing " +
          data.items.length +
          " of " +
          data.total +
          " events, newest first."
      }
      error={error}
      loading={!data}
      tools={
        <button disabled={!data?.items.length} onClick={download}>
          <Download />
          Export activity
        </button>
      }
    >
      <div className="toolbar">
        {desk.box?.personal && (
          <select
            aria-label="Activity type"
            value={group}
            onChange={(e) => {
              setGroup(e.target.value);
              desk.remember(e.target.value);
            }}
          >
            <option value="">All activity</option>
            <option value="operations">Operations</option>
            <option value="runs">AI runs</option>
            <option value="experiments">Experiments</option>
            <option value="pipelines">Pipelines</option>
            <option value="returns">Client returns</option>
            <option value="workflows">AI workflows</option>
            <option value="access">Client access</option>
          </select>
        )}
        <SearchBox
          placeholder="Search actor, action or enquiry"
          value={query}
          set={setQuery}
        />
      </div>
      <div className="panel audit">
        {data?.items.map((event, i) => (
          <article key={i}>
            <History />
            <div>
              <strong>{event.action}</strong>
              <small>
                {event.actor} · {new Date(event.created_at).toLocaleString()}
              </small>
            </div>
            {event.screen && event.focus && (
              <button
                className="plain case-link"
                onClick={() => desk.jump(event.screen!, event.focus!)}
              >
                {event.screen === "team"
                  ? "Client access"
                  : event.screen === "approvals"
                    ? "App return"
                    : event.screen === "flows"
                      ? "Workflow"
                      : event.screen === "traces"
                        ? "Trace"
                        : event.screen === "pipelines"
                          ? "Pipeline"
                          : "Results"}{" "}
                <ArrowUpRight />
              </button>
            )}
            {event.key && event.enquiry_id && (
              <CaseLink
                desk={desk}
                id={event.enquiry_id}
                reference={event.key}
              />
            )}
          </article>
        ))}
        {!data?.items.length && (
          <div className="empty">No matching activity.</div>
        )}
      </div>
    </Page>
  );
}

const Decisions = lazy(() => import("./Decisions"));
export function Approvals({ desk }: PageProps) {
  if (desk.box?.personal && desk.box.role === "manager")
    return (
      <Suspense fallback={<div className="empty">Reading decisions…</div>}>
        <Decisions desk={desk} />
      </Suspense>
    );
  return <RecoveryPlans desk={desk} />;
}

function RecoveryPlans({ desk }: PageProps) {
  const [filter, set] = useState("");
  const { data, error } = useData<{ items: Plan[]; total: number }>(
    "approvals",
    desk,
  );
  const items = data?.items.filter((p) => !filter || p.state === filter) ?? [];
  return (
    <Page
      desk={desk}
      title="Approvals"
      subtitle="Inspect a proposed change in its original case. Verification follows the decision."
      error={error}
      loading={!data}
      tools={
        <select
          aria-label="Plan state"
          value={filter}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">All plans</option>
          {[
            "proposed",
            "dispatching",
            "review",
            "verified",
            "cancelled",
            "expired",
            "superseded",
          ].map((p) => (
            <option key={p} value={p}>
              {title(p)}
            </option>
          ))}
        </select>
      }
    >
      {data && data.total > 200 && <p>Showing the latest 200 plans.</p>}
      <div className="plan-grid">
        {items.map((plan) => (
          <article className="panel" key={plan.id}>
            <div className="between">
              <code>
                PLAN-{plan.id} · REV {plan.revision}
              </code>
              <span className={"label " + plan.state}>{title(plan.state)}</span>
            </div>
            <h3>{plan.key}</h3>
            <p>
              Assign {plan.target} to {plan.owner}
            </p>
            <dl>
              <dt>Proposed by</dt>
              <dd>{plan.author}</dd>
              <dt>Created</dt>
              <dd>{stamp(plan.created)}</dd>
              {plan.reviewer ? (
                <>
                  <dt>Reviewed by</dt>
                  <dd>{plan.reviewer}</dd>
                </>
              ) : (
                <>
                  <dt>Expires</dt>
                  <dd>{stamp(plan.expires)}</dd>
                </>
              )}
            </dl>
            {plan.reason && <p>{plan.reason}</p>}
            <button onClick={() => openCase(desk, plan.key, plan.enquiry)}>
              {plan.state === "proposed" ? "Open for review" : "View case"}
              <ArrowUpRight />
            </button>
          </article>
        ))}
      </div>
      {!items.length && (
        <section className="empty panel">
          <ShieldCheck />
          <h3>No {filter} plans</h3>
          <p>
            Preview an assignment on a sandbox job with a missing owner to start
            a review.
          </p>
          <button onClick={() => desk.go("inbox", { status: "mismatch" })}>
            View mismatches
          </button>
        </section>
      )}
    </Page>
  );
}
