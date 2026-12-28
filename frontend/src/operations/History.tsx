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
  const { data, error } = useData<{ items: Event[]; total: number }>(
    "activity?q=" + encodeURIComponent(query),
    desk,
  );
  function download() {
    if (data)
      csvDownload("relay-activity", [
        ["UTC", "Actor", "Reference", "Action"],
        ...data.items.map((v) => [
          v.created_at,
          v.actor,
          v.key || "",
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

export function Approvals({ desk }: PageProps) {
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
