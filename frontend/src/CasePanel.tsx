import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  UserPlus,
  UserMinus,
  ClipboardCheck,
  Download,
  RefreshCw,
  Check,
  FileSearch,
  FlaskConical,
  Clock3,
  Link,
  ArrowRight,
  TriangleAlert,
  LoaderCircle,
  X,
} from "lucide-react";
import {
  api,
  clock,
  heading,
  stamp,
  review,
  download,
  type Detail,
  type Inbox,
  type Report,
  type Row,
} from "./api";
import { Tag } from "./Identity";
import { Route, Evidence, Investigation, Timeline } from "./Evidence";

type Stage = "source" | "attempt" | "crm";
type Props = {
  row: Row;
  box: Inbox;
  d: Detail;
  refresh: () => Promise<void>;
  back: () => void;
  jump: import("./useInbox").Desk["jump"];
};
type Action =
  | "assign"
  | "release"
  | "simulate"
  | "investigate"
  | "recheck"
  | "note"
  | "preview"
  | "approve"
  | "cancel";

export default function CasePanel({ row, box, d, refresh, back, jump }: Props) {
  const local =
    box.personal && d.adapter === "Fielddesk" && row.key.startsWith("FD-");
  const latest =
    local && d.attempts.at(-1)?.event_id.match(/^fielddesk-run-(\d+)$/)?.[1];
  const demo = box.role === "demo" || box.training,
    snapshot = box.role === "snapshot",
    write = box.role !== "viewer" && !snapshot;
  const [tab, setTab] = useState("Evidence"),
    [stage, setStage] = useState<Stage>();
  const [report, setReport] = useState<Report | null>(d.report);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(""),
    [message, setMessage] = useState("");
  const [reason, setReason] = useState(""),
    [expired, setExpired] = useState(false);
  const plan = useRef<HTMLDialogElement>(null),
    [openPlan, setOpenPlan] = useState(false);
  useEffect(() => {
    setReport(d.report);
  }, [d.report]);
  useEffect(() => {
    setReason("");
    setExpired(false);
    if (!d.plan) {
      plan.current?.close();
      return;
    }
    const timer = setTimeout(
      () => setExpired(true),
      Math.max(0, Date.parse(d.plan.expires) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [d.plan?.id]);
  useEffect(() => {
    if (openPlan && d.plan && !plan.current?.open) plan.current?.showModal();
  }, [openPlan, d.plan]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 4000);
    return () => clearTimeout(timer);
  }, [message]);
  function select(stage?: Stage) {
    setStage(stage);
    setTab("Evidence");
  }
  async function act(name: Action, extra: Record<string, string> = {}) {
    if (busy) return false;
    setBusy(name);
    setError("");
    setMessage("");
    try {
      const answer = await api<Report>("incidents/" + row.id + "/" + name, {
        revision: d.revision,
        reason,
        plan: d.plan?.id,
        ...extra,
      });
      if (name === "simulate" || name === "recheck") select();
      if (name === "investigate") {
        setReport(answer);
        setTab("Investigation");
      }
      if (name === "preview") setOpenPlan(true);
      if (name === "approve" || name === "cancel") {
        plan.current?.close();
        setTab("Timeline");
        setMessage(
          name === "approve"
            ? "Read-back completed. Check the latest outcome."
            : "Plan cancelled.",
        );
      }
      if (name === "assign" || name === "release")
        setMessage(
          name === "assign" ? "Assigned to you." : "Returned to the queue.",
        );
      await refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      if (name !== "approve" && name !== "cancel") await refresh();
      return false;
    } finally {
      setBusy("");
    }
  }
  function exportReport() {
    const scoped =
      report?.revision === d.revision
        ? {
            mode: report.mode,
            next: report.next,
            citations: report.citations,
            question: report.question,
          }
        : undefined;
    download("relay-case-" + row.id + ".json", {
      case: row.id,
      outcome: row.status,
      revision: d.revision,
      submitted: row.submitted,
      rule: d.rule,
      verification: d.observations,
      investigation: scoped,
      snapshotAt: box.snapshotAt,
    });
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setMessage("Case link copied. Workspace access is required.");
    } catch {
      setError("Copy this page’s address to share the case link.");
    }
  }
  const canClaim =
    write &&
    (review(row) || row.status === "unknown") &&
    (!row.owner || row.owner === box.actor);
  return (
    <article className="case">
      <div className="case-scroll">
        <div className="case-top between">
          <div className="inline">
            <button
              className="plain back"
              aria-label="All enquiries"
              onClick={back}
            >
              <ArrowLeft />
            </button>
            <code>{row.key}</code>
            <Tag status={row.status} />
          </div>
          <div className="inline">
            {write && (
              <button
                className="plain"
                disabled={!!busy}
                aria-label={
                  local
                    ? "Read Fielddesk again"
                    : demo && !d.lab
                      ? "Recheck fixture"
                      : "Read CRM again"
                }
                title="Read destination again"
                onClick={() => act("recheck")}
              >
                <RefreshCw className={busy === "recheck" ? "spin" : ""} />
              </button>
            )}
            <button
              className="plain"
              onClick={copy}
              title="Copy case link"
              aria-label="Copy case link"
            >
              <Link />
            </button>
            <button
              className="plain"
              title="Export redacted report"
              aria-label="Export report"
              onClick={exportReport}
            >
              <Download />
            </button>
          </div>
        </div>
        <h2>{heading(row)}</h2>
        {d.lab && (
          <div className="warning">
            <FlaskConical />
            Local n8n run · Synthetic records in the CRM simulator
          </div>
        )}
        <p className="reason">{row.reason}</p>
        {local && (
          <div className="inline fd-links">
            <button onClick={() => jump("fielddesk", row.key.slice(3))}>
              Open Fielddesk
              <ArrowRight />
            </button>
            {latest && (
              <button onClick={() => jump("traces", latest)}>
                Trace #{latest}
                <ArrowRight />
              </button>
            )}
          </div>
        )}
        <div className="factline">
          <Clock3 />
          Submitted {stamp(row.submitted)}
          {row.owner && (
            <>
              <span>·</span>
              {row.owner}
            </>
          )}
        </div>
        {row.status === "verified" &&
          ["timeout", "error"].includes(row.attempt || "") && (
            <div className="warning">
              <TriangleAlert />
              The attempt reported a problem, but the job exists. Do not send it
              again.
            </div>
          )}
        {snapshot && (
          <div className="warning">
            <Clock3 />
            Historical comparison as of{" "}
            {new Date(box.snapshotAt!).toLocaleString()}. No live rechecks.
          </div>
        )}
        <Route
          row={row}
          d={d}
          stage={tab === "Evidence" ? stage : undefined}
          select={(s) =>
            select(stage === s && tab === "Evidence" ? undefined : s)
          }
        />
        <nav aria-label="Case details" className="tabs">
          {["Evidence", "Timeline", "Investigation"].map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                setStage(undefined);
                setTab(t);
              }}
            >
              {t}
              {t === "Investigation" && d.report && <i />}
            </button>
          ))}
        </nav>
        {tab === "Evidence" ? (
          <Evidence row={row} d={d} stage={stage} />
        ) : tab === "Timeline" ? (
          <Timeline
            row={row}
            d={d}
            busy={!!busy}
            note={write ? (text) => act("note", { text }) : undefined}
          />
        ) : (
          <Investigation d={d} report={report} onCite={select} />
        )}
        {demo && write && !d.lab && (
          <div className="simulation between">
            <label htmlFor="scenario">
              <FlaskConical />
              Simulate a handoff
            </label>
            <select
              id="scenario"
              value=""
              disabled={!!busy}
              onChange={(e) => act("simulate", { scenario: e.target.value })}
            >
              <option disabled value="">
                Choose scenario
              </option>
              <option value="lost-response">Response lost after save</option>
              <option value="disconnected">CRM offline</option>
              <option value="dropped-trigger">Dropped trigger</option>
              <option value="unassigned">Owner missing</option>
              <option value="duplicate-jobs">Duplicate jobs</option>
              <option value="wrong-branch">Wrong branch</option>
              <option value="delayed">Delayed handoff</option>
              <option value="stale-read">Stale CRM data</option>
              <option value="reconnected">Restore healthy handoff</option>
            </select>
          </div>
        )}
      </div>
      {error && !plan.current?.open && <p role="alert">{error}</p>}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {box.role !== "viewer" && !!d.revision && (
        <footer>
          <button
            className="primary"
            disabled={!!busy}
            onClick={() => act("investigate")}
          >
            {busy === "investigate" ? (
              <LoaderCircle className="spin" />
            ) : (
              <FileSearch />
            )}
            {busy === "investigate" ? "Investigating…" : "Investigate"}
          </button>
          {d.canFix && (
            <button
              disabled={!!busy}
              onClick={() =>
                d.plan && !expired ? setOpenPlan(true) : act("preview")
              }
            >
              <ClipboardCheck />
              {d.plan && !expired ? "Review plan" : "Preview change"}
            </button>
          )}
          {canClaim && (
            <button
              disabled={!!busy}
              className="claim"
              onClick={() => act(row.owner ? "release" : "assign")}
            >
              {row.owner ? <UserMinus /> : <UserPlus />}
              {row.owner ? "Release" : "Assign to me"}
            </button>
          )}
        </footer>
      )}
      <dialog
        ref={plan}
        aria-labelledby="plan-title"
        onClose={() => {
          setOpenPlan(false);
          setError("");
        }}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        {d.plan && (
          <>
            <div className="between">
              <h2 id="plan-title">Review assignment</h2>
              <button
                className="plain"
                aria-label="Close review"
                onClick={() => plan.current?.close()}
              >
                <X />
              </button>
            </div>
            <p>
              Sandbox job <code>{d.plan.target}</code> · Revision {d.revision} ·
              Expires {clock(d.plan.expires)}
            </p>
            <div className="plan-diff">
              <span>Unassigned</span>
              <ArrowRight />
              <strong>{d.plan.owner}</strong>
            </div>
            <p>
              Approval assigns this sandbox job and rechecks it. Cancelling
              leaves the job unchanged.{" "}
              {d.lab
                ? "Only the loopback CRM simulator receives this change."
                : "No external records or messages are affected."}
            </p>
            <p>
              {box.training
                ? "Proposed by " + d.plan.author + "."
                : "This demo simulates a second reviewer."}
            </p>
            {d.plan.canReview ? (
              <>
                <label>
                  Review reason
                  <input
                    value={reason}
                    maxLength={200}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="What did you confirm?"
                  />
                </label>
                {expired && (
                  <p role="alert">
                    This plan expired. Close it and preview a new change.
                  </p>
                )}
                {error && <p role="alert">{error}</p>}
                <div className="dialog-actions">
                  <button
                    disabled={!reason.trim() || !!busy}
                    onClick={() => act("cancel")}
                  >
                    Cancel
                  </button>
                  <button
                    className="primary"
                    disabled={!reason.trim() || !!busy || expired}
                    onClick={() => act("approve")}
                  >
                    <Check />
                    Approve &amp; verify
                  </button>
                </div>
              </>
            ) : (
              <div className="notice">
                Waiting for a different account with the reviewer role. They can
                open this proposal from Approvals.
              </div>
            )}
          </>
        )}
      </dialog>
    </article>
  );
}
