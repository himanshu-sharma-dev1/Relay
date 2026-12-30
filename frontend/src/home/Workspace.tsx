import {
  GitPullRequestArrow,
  Workflow,
  FileScan,
  MailOpen,
  ArrowUpRight,
  Bot,
  Plus,
  TriangleAlert,
  Network,
  FlaskConical,
  ShieldCheck,
  LoaderCircle,
  RefreshCw,
  PlugZap,
  ArrowRight,
  Library,
} from "lucide-react";
import { scopedPath } from "../projects/scope";
import { RequestState, useData, type PageProps } from "../operations/shared";
import { stamp, type Screen } from "../api";
import { states } from "../pipelines/types";
import type { WorkspaceSnapshot } from "./snapshot";
import RunHistory from "./RunHistory";
import Resume from "./Resume";
import Examples from "./Examples";
import { WalkPicker } from "./Walkthrough";
import Starter from "./Starter";
import "./workspace-home.css";

const tasks = [
  [
    "devops",
    "DevOps Copilot",
    "Identify the failing build step",
    GitPullRequestArrow,
  ],
  ["support", "Support desk", "Route a ticket and draft a reply", MailOpen],
  [
    "invoice",
    "Document intelligence",
    "Check an invoice against its totals",
    FileScan,
  ],
] as const;
const sourceLabels = {
  devops: "GitHub Actions",
  support: "Fielddesk",
  invoice: "Fielddesk",
};
export default function Workspace({ desk }: PageProps) {
  const { data, error, refreshing } = useData<WorkspaceSnapshot>(
    scopedPath("workspace-home", desk.task),
    desk,
  );
  if (!data)
    return (
      <div className="workspace-page aw">
        <RequestState
          title="AI workspace"
          error={error}
          retry={() => desk.load()}
        />
      </div>
    );
  const t = data.totals;
  return (
    <div className="workspace-page aw">
      <div className="aw-main">
        <header className="aw-top">
          <div>
            <small>
              Personal workspace <i /> {stamp(data.checked)}
            </small>
            <h2>Build, test and run AI agents</h2>
            <p>
              Catch wrong data before it reaches your app. Compare answers with
              trusted facts and check what arrived.
            </p>
          </div>
          <div>
            <button aria-label="Refresh workspace" onClick={() => desk.load()}>
              {refreshing ? <LoaderCircle className="spin" /> : <RefreshCw />}
            </button>
            <WalkPicker
              desk={desk}
              data={{
                ...data.walkthrough,
                pipeline: data.paths[0]?.id,
                experiment: data.recent[0]?.id,
              }}
            />
            <button onClick={() => desk.jump("developer", "connect")}>
              <PlugZap />
              Connect an app
            </button>
            <button
              className="primary"
              onClick={() => desk.jump("agents", "new")}
            >
              <Plus />
              New agent
            </button>
          </div>
        </header>
        {error && <p role="alert">{error}</p>}
        {!data.configured && (
          <div className="aw-alert">
            <TriangleAlert /> Gemini needs a key for new model runs.
            <button onClick={() => desk.go("assistant")}>
              Configure Gemini
            </button>
          </div>
        )}
        {!t.agents && <Starter desk={desk} />}
        <section className="aw-tasks" aria-label="Three AI projects">
          {tasks.map(([kind, name, action, Icon], i) => {
            const last = data.byTask[kind];
            const count =
              kind === "devops" ? t.inspected : (data.tasks[kind] ?? 0);
            return (
              <button
                className={"aw-task aw-" + kind}
                key={kind}
                aria-label={"Open " + name}
                onClick={() => desk.jump("projects", kind)}
              >
                <span className="aw-pair">
                  <i>
                    <Icon />
                  </i>
                  <small>
                    0{i + 1} / {sourceLabels[kind]}
                  </small>
                  <ArrowUpRight />
                </span>
                <strong>{name}</strong>
                <span>{action}</span>
                <span className="aw-task-foot">
                  <small>
                    {count}{" "}
                    {kind === "devops"
                      ? "inspected"
                      : (kind === "support" ? "ticket" : "invoice") +
                        (count === 1 ? "" : "s")}
                  </small>
                  <small>
                    {last ? (
                      <>
                        <i className={last.passed ? "ok" : "hold"} /> #
                        {last.latest} · {last.passed ? "Passed" : "Check run"}
                      </>
                    ) : (
                      "Ready for input"
                    )}
                  </small>
                </span>
              </button>
            );
          })}
        </section>
        {desk.box?.personal && <Examples desk={desk} />}
        <Resume desk={desk} data={data} />
        <div className="aw-split">
          <RunHistory desk={desk} data={data} />
          <section className="aw-panel aw-activity">
            <header>
              <h3>
                {t.queued || data.paths.length
                  ? "Needs a decision"
                  : "Start a review"}
              </h3>
              {(t.queued > 0 || data.paths.length > 0) && (
                <small>{t.reviews + t.queued - t.receipts}</small>
              )}
            </header>
            {data.decisions.slice(0, 3).map((s) => (
              <button key={s.id} onClick={() => desk.jump("pipelines", s.id)}>
                <Network />
                <span>
                  <b>{s.name}</b>
                  <small>Review step {s.done}</small>
                </span>
                <ArrowRight />
              </button>
            ))}
            {data.requests.slice(0, 4).map((item) => (
              <button
                onClick={() => desk.jump("fielddesk", item.id)}
                key={item.id}
              >
                {item.project === "invoice" ? <FileScan /> : <MailOpen />}
                <span>
                  <b>
                    {item.project === "invoice" ? "Invoice" : "Ticket"} ·{" "}
                    {item.id}
                  </b>
                  <small>
                    {
                      {
                        queued: "Waiting for a run",
                        ready: "Review the draft",
                        blocked: "Blocked · inspect checks",
                        conflict: "Check receipt",
                      }[item.state]
                    }
                  </small>
                </span>
                <ArrowRight />
              </button>
            ))}
            {!data.requests.length && !data.decisions.length && (
              <p>
                {t.queued || data.paths.length
                  ? "No drafts or pipeline steps are waiting for a decision."
                  : "Bring in a request and check the result before returning it to the source."}
              </p>
            )}
            {!t.queued && (
              <button onClick={() => desk.go("fielddesk")}>
                <MailOpen />
                <span>
                  <b>Open the Fielddesk queue</b>
                  <small>Enter a ticket or load four examples</small>
                </span>
                <ArrowRight />
              </button>
            )}
            {(t.queued > 0 || data.paths.length > 0) && (
              <button onClick={() => desk.go("approvals")}>
                <ShieldCheck />
                <span>
                  <b>Approvals and receipts</b>
                  <small>
                    {t.receipts} verified · {t.queued} recent{" "}
                    {t.queued === 1 ? "request" : "requests"}
                  </small>
                </span>
                <ArrowUpRight />
              </button>
            )}
            {desk.box && desk.box.folders.review > 0 && (
              <button onClick={() => desk.go("inbox", { status: "review" })}>
                <TriangleAlert />
                <span>
                  <b>Check handoff outcomes</b>
                  <small>
                    {desk.box.folders.review}{" "}
                    {desk.box.folders.review === 1 ? "needs" : "need"} review in
                    the shared inbox
                  </small>
                </span>
                <ArrowRight />
              </button>
            )}
            {!data.decisions.length && t.pipelines > 0 && (
              <button onClick={() => desk.go("pipelines")}>
                <Network />
                <span>
                  <b>Inspect a pipeline</b>
                  <small>Preview its steps and approvals</small>
                </span>
                <ArrowRight />
              </button>
            )}
          </section>
        </div>
        <div className="aw-split">
          <section className="aw-panel aw-activity">
            <header>
              <h3>Recent work</h3>
              <small>Across the workspace</small>
            </header>
            {data.paths.map((p) => (
              <button
                key={"p" + p.id}
                onClick={() => desk.jump("pipelines", p.id)}
              >
                <Network />
                <span>
                  <b>{p.name}</b>
                  <small>
                    Pipeline #{p.id} · {states[p.state]} · {p.done} of {p.total}{" "}
                    steps
                  </small>
                </span>
                <small>{stamp(p.created)}</small>
                <ArrowUpRight />
              </button>
            ))}
            {data.recent.map((e) => (
              <button
                key={"e" + e.id}
                onClick={() => desk.jump("experiments", e.id)}
              >
                <FlaskConical />
                <span>
                  <b>{e.name}</b>
                  <small>
                    Experiment #{e.id} · {e.matched}/{e.steps} matches ·{" "}
                    {e.regressions} regressions
                  </small>
                </span>
                <small>{stamp(e.created)}</small>
                <ArrowUpRight />
              </button>
            ))}
            <button onClick={() => desk.jump("flows", "work")}>
              <Workflow />
              <span>
                <b>AI workflows</b>
                <small>
                  Route requests, review model steps and verify n8n receipts
                </small>
              </span>
              <ArrowRight />
            </button>
            {!data.recent.length && !data.paths.length && (
              <p>
                Save an agent, then run a comparison on a labeled dataset or
                connect two agents in a pipeline.
              </p>
            )}
            <button onClick={() => desk.go("experiments")}>
              <FlaskConical />
              <span>
                <b>Compare agent versions</b>
                <small>
                  {t.datasets} saved {t.datasets === 1 ? "dataset" : "datasets"}{" "}
                  · {t.experiments}{" "}
                  {t.experiments === 1 ? "experiment" : "experiments"}
                </small>
              </span>
              <ArrowRight />
            </button>
          </section>
          <section className="aw-panel aw-activity">
            <header>
              <h3>Workspace resources</h3>
            </header>
            {(
              [
                [
                  "agents",
                  Bot,
                  "Agents",
                  t.agents + " saved · " + t.published + " published",
                ],
                [
                  "knowledge",
                  Library,
                  "Knowledge",
                  t.documents +
                    (t.documents === 1
                      ? " active document"
                      : " active documents"),
                ],
                [
                  "pipelines",
                  Network,
                  "Pipelines",
                  t.pipelines +
                    (t.pipelines === 1
                      ? " saved pipeline"
                      : " saved pipelines"),
                ],
                [
                  "developer",
                  PlugZap,
                  "App connections",
                  t.clients + " active keys · " + t.traces + " app traces",
                ],
                [
                  "builds",
                  GitPullRequestArrow,
                  "Build monitor",
                  t.builds + " observed attempts",
                ],
              ] as const
            ).map(([screen, Icon, title, label]) => (
              <button onClick={() => desk.go(screen as Screen)} key={screen}>
                <Icon />
                <span>
                  <b>{title}</b>
                  <small>{label}</small>
                </span>
                <ArrowUpRight />
              </button>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}
