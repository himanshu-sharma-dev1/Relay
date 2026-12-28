import { useState } from "react";
import {
  GitPullRequestArrow,
  FileScan,
  MailOpen,
  ArrowUpRight,
  Bot,
  Plus,
  Activity,
  TriangleAlert,
  Network,
  FlaskConical,
  ShieldCheck,
  LoaderCircle,
  RefreshCw,
  PlugZap,
  ArrowRight,
  Library,
  Coins,
  MessagesSquare,
} from "lucide-react";
import { useData, type PageProps } from "../operations/shared";
import { stamp, type Screen } from "../api";
import { duration, runName, summary, type Budget } from "../observe/metrics";
import { states, type Entry as Pipeline } from "../pipelines/types";
import type { Entry } from "../evaluate/types";
import { outcome, price, type Run, type Id } from "../projects/types";
import { WalkPicker } from "./Walkthrough";
import type { WalkTargets } from "./walks";
import Starter from "./Starter";
import "./workspace-home.css";

type Data = {
  walkthrough: WalkTargets;
  checked: string;
  configured: boolean;
  provider: string;
  budget: Budget;
  totals: Record<string, number>;
  runs: Run[];
  recent: Entry[];
  paths: Pipeline[];
  decisions: Pipeline[];
  requests: { state: string; project: Id; id: string }[];
  tasks: Record<string, number>;
};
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
  const { data, error } = useData<Data>("workspace-home", desk);
  if (!data)
    return (
      <div className="empty">
        {error || (
          <>
            <LoaderCircle className="spin" />
            Opening your AI workspace…
          </>
        )}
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
              Start with a task, follow the model and tool calls, then check the
              result.
            </p>
          </div>
          <div>
            <button aria-label="Refresh workspace" onClick={() => desk.load()}>
              <RefreshCw />
            </button>
            <WalkPicker
              desk={desk}
              data={{
                ...data.walkthrough,
                pipeline: data.paths[0]?.id,
                experiment: data.recent[0]?.id,
              }}
            />
            <button onClick={() => desk.go("developer")}>
              <PlugZap />
              Connect an app
            </button>
            <button className="primary" onClick={() => desk.go("agents")}>
              <Plus />
              Agent studio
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
            const rows = data.runs.filter((r) => r.project === kind),
              last = rows[0];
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
                        <i className={last.passed ? "ok" : "hold"} /> #{last.id}{" "}
                        · {outcome(last)}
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
        <div className="aw-split">
          <Monitor desk={desk} data={data} />
          <section className="aw-panel aw-activity">
            <header>
              <h3>Needs a decision</h3>
              <small>{t.reviews + t.queued - t.receipts}</small>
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
                <ShieldCheck /> All caught up. New Fielddesk requests and
                pipeline reviews will appear here.
              </p>
            )}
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
            <button onClick={() => desk.jump("traces", "review")}>
              <MessagesSquare />
              <span>
                <b>Rate model responses</b>
                <small>{t.unreviewed} unrated runs</small>
              </span>
              <ArrowUpRight />
            </button>
          </section>
        </div>
        <div className="aw-split">
          <section className="aw-panel aw-activity">
            <header>
              <h3>Recent work</h3>
              <small>Experiments & pipelines</small>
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
                  {t.datasets} saved datasets · {t.experiments} experiments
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
                  t.documents + " active documents",
                ],
                [
                  "pipelines",
                  Network,
                  "Pipelines",
                  t.pipelines + " saved paths",
                ],
                [
                  "developer",
                  PlugZap,
                  "App connections",
                  t.traces + " external traces",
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
function Monitor({ desk, data }: PageProps & { data: Data }) {
  const [selected, pick] = useState<number>();
  const rows = data.runs.slice(0, 40).reverse();
  const run = rows.find((r) => r.id === selected) ?? rows.at(-1);
  const stats = summary(rows);
  const peak = Math.max(1, ...rows.map((r) => r.ms));
  return (
    <section className="aw-panel aw-observe">
      <header>
        <h3>
          <Activity />
          Execution history
        </h3>
        <button onClick={() => desk.go("traces")}>
          Explore all {data.totals.runs} runs <ArrowUpRight />
        </button>
      </header>
      <div className="aw-metrics">
        <div>
          <small>Checks passed</small>
          <b>{rows.length ? stats.passed + " / " + rows.length : "—"}</b>
        </div>
        <div>
          <small>p95 latency</small>
          <b>{stats.p95 == null ? "—" : duration(stats.p95)}</b>
        </div>
        <button onClick={() => desk.jump("traces", "cost")}>
          <small>
            Est. spend <Coins />
          </small>
          <b>{stats.priced ? "$" + stats.cost.toFixed(5) : "—"}</b>
        </button>
        <div>
          <small>Daily calls</small>
          <b>
            {data.budget.used} / {data.budget.limit}
          </b>
        </div>
      </div>
      {run ? (
        <>
          <div className="aw-chart" aria-label="Run duration by execution">
            {rows.map((r) => (
              <button
                key={r.id}
                aria-label={"Select run " + r.id}
                aria-pressed={r.id === run.id}
                title={"#" + r.id + " · " + runName(r) + " · " + duration(r.ms)}
                onClick={() => pick(r.id)}
                onFocus={() => pick(r.id)}
              >
                <i
                  className={r.passed ? "ok" : "hold"}
                  style={{ height: Math.max(4, (100 * r.ms) / peak) + "%" }}
                />
              </button>
            ))}
          </div>
          <div className="aw-legend">
            <small>
              Last {rows.length} runs · {stats.priced} fully priced
            </small>
            <small>
              <i className="ok" />
              Passed <i className="hold" />
              Held or failed
            </small>
          </div>
          <button
            className="aw-selection"
            onClick={() => desk.jump("traces", run.id)}
          >
            <span>
              <b>
                #{run.id} · {runName(run)}
              </b>
              <small>
                {run.source} · {duration(run.ms)} · {price(run)}
              </small>
            </span>
            <span className={run.passed ? "aw-pass" : "aw-hold"}>
              {outcome(run)}
            </span>
            <ArrowUpRight />
          </button>
        </>
      ) : (
        <div className="aw-first">
          <Activity />
          <p>
            Each project run becomes a trace with checks, latency and usage.
            Start with an inspected source.
          </p>
          <button onClick={() => desk.go("projects")}>
            Run your first task
          </button>
        </div>
      )}
      <small>
        {data.configured ? "Configured · " + data.provider : "Setup required"} ·
        Daily calls include other tools.
      </small>
    </section>
  );
}
