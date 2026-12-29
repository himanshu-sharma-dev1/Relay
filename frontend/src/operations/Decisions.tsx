import { useState } from "react";
import ClientReturns from "./ClientReturns";
import { states as labels, type Delivery } from "../examples/contract";
import {
  ArrowUpRight,
  Mail,
  FileText,
  Network,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import type { Summary } from "../workflows/model";
import type { Item } from "../fielddesk/Desk";
import { states, type Library } from "../pipelines/types";
import { Page, useData, type PageProps, SearchBox } from "./shared";
import "./decisions.css";

const stages = [
  "All",
  "Needs review",
  "Held",
  "In progress",
  "Closed",
] as const;
type Phase = (typeof stages)[number];
type Decision = {
  id: string | number;
  name: string;
  kind: "App" | "Workflow" | "Pipeline" | "Invoice" | "Ticket";
  detail: string;
  label: string;
  phase: Phase;
  action: string;
};
const returns: Record<Item["state"], [Phase, string, string]> = {
  ready: ["Needs review", "Draft ready", "Review draft"],
  queued: ["In progress", "Unprocessed", "Inspect request"],
  blocked: ["Held", "Checks failed", "Inspect checks"],
  conflict: ["Held", "Receipt conflict", "Compare return"],
  verified: ["Closed", "Receipt verified", "View receipt"],
};
function collect(
  items: Item[],
  pipelines: Library["history"],
  workflows: Summary[],
  deliveries: Delivery[],
) {
  const rows: Decision[] = workflows.map((w) => ({
    id: "work-" + w.id,
    kind: "Workflow",
    name: w.name,
    label: "Approval needed",
    phase: "Needs review",
    detail: "Run #" + w.id + " · v" + w.revision + " · " + w.cursor,
    action: "Review workflow",
  }));
  for (const x of deliveries) {
    const pending = ["review", "expired"].includes(x.state);
    rows.push({
      kind: "App",
      id: "return-" + x.id,
      name: x.name,
      detail: x.source_id + " · v" + x.source_version + " · trace #" + x.run,
      label: labels[x.state],
      phase: pending
        ? "Needs review"
        : x.state === "approved"
          ? "In progress"
          : ["verified", "rejected"].includes(x.state)
            ? "Closed"
            : "Held",
      action: pending ? "Review return" : "Open return",
    });
  }
  for (const r of pipelines) {
    const review = r.state === "review",
      held = r.state === "blocked" || r.state === "condition";
    rows.push({
      kind: "Pipeline",
      id: r.id,
      name: r.name,
      detail: "Run #" + r.id + " · " + r.done + " / " + r.total + " steps",
      label: states[r.state],
      phase: review
        ? "Needs review"
        : held
          ? "Held"
          : r.state === "ready"
            ? "In progress"
            : "Closed",
      action: review
        ? "Review step"
        : r.state === "ready"
          ? "Resume run"
          : "View run",
    });
  }
  for (const r of items) {
    const [phase, label, action] = returns[r.state];
    rows.push({
      kind: r.project === "invoice" ? "Invoice" : "Ticket",
      id: r.id,
      name: r.summary || r.id,
      detail:
        r.id +
        " · " +
        r.attempts +
        (r.attempts === 1 ? " attempt" : " attempts"),
      phase,
      label,
      action,
    });
  }
  return rows.sort((a, b) => stages.indexOf(a.phase) - stages.indexOf(b.phase));
}
export default function Decisions({ desk }: PageProps) {
  const deskData = useData<{ items: Item[] }>("fielddesk", desk),
    deliveries = useData<{ items: Delivery[] }>("returns", desk),
    workflows = useData<{ items: Summary[] }>("workflows?queue=1", desk),
    flows = useData<Library>("pipelines", desk);
  const [stage, show] = useState<Phase>("All"),
    [query, find] = useState("");
  const selected = Number(desk.entry?.match(/^return-(\d+)$/)?.[1]);
  if (selected)
    return (
      <ClientReturns
        desk={desk}
        items={deliveries.data?.items ?? []}
        id={selected}
      />
    );
  const rows = collect(
    deskData.data?.items ?? [],
    flows.data?.history ?? [],
    workflows.data?.items ?? [],
    deliveries.data?.items ?? [],
  );
  const visible = rows.filter(
    (r) =>
      (stage === "All" || stage === r.phase) &&
      [r.kind, r.name, r.detail, r.label]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <Page
      desk={desk}
      title="Approvals"
      subtitle="Review a client draft or decide whether a workflow or pipeline may continue."
      loading={
        !deskData.data || !flows.data || !deliveries.data || !workflows.data
      }
      error={
        deskData.error || flows.error || workflows.error || deliveries.error
      }
      tools={
        <button onClick={() => desk.load()}>
          <RefreshCw /> Refresh decisions
        </button>
      }
    >
      <div className="decision-tools">
        <div
          className="decision-filter"
          role="group"
          aria-label="Filter decisions"
        >
          {stages.map((s) => (
            <button key={s} aria-pressed={stage === s} onClick={() => show(s)}>
              {s}{" "}
              <code>
                {s === "All"
                  ? rows.length
                  : rows.filter((r) => r.phase === s).length}
              </code>
            </button>
          ))}
        </div>
        <SearchBox set={find} value={query} placeholder="Search decisions" />
      </div>
      <section className="panel decision-list" aria-label="Decisions">
        {visible.map((r) => {
          const Icon =
            r.kind === "Pipeline" || r.kind === "Workflow"
              ? Network
              : r.kind === "Invoice"
                ? FileText
                : Mail;
          return (
            <article key={r.kind + "-" + r.id} data-phase={r.phase}>
              <div className="decision-kind">
                <Icon />
                {r.kind}
              </div>
              <div className="decision-name">
                <b>{r.name}</b>
                <small>{r.detail}</small>
              </div>
              <span>{r.label}</span>
              <button
                onClick={() =>
                  desk.jump(
                    r.kind === "App"
                      ? "approvals"
                      : r.kind === "Workflow"
                        ? "flows"
                        : r.kind === "Pipeline"
                          ? "pipelines"
                          : "fielddesk",
                    r.id,
                  )
                }
              >
                {r.action}
                <ArrowUpRight />
              </button>
            </article>
          );
        })}
        {!visible.length && (
          <div className="empty">
            <ShieldCheck />
            {rows.length ? (
              <>
                <h3>No matching decisions</h3>
                <button
                  onClick={() => {
                    show("All");
                    find("");
                  }}
                >
                  Clear filters
                </button>
              </>
            ) : (
              <>
                <h3>Start a review</h3>
                <p>
                  Process a ticket or use a checkpoint in a pipeline to review
                  it here.
                </p>
                <button onClick={() => desk.go("fielddesk")}>
                  Open Fielddesk
                </button>
                <button onClick={() => desk.go("pipelines")}>
                  Open pipelines
                </button>
              </>
            )}
          </div>
        )}
      </section>
      <p className="decision-note">
        Up to 100 records per source. An approved app draft still needs
        collection and an independent read.
      </p>
    </Page>
  );
}
