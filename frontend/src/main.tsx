import { AgentProvider } from "./assistant/useInvestigation";
import { AgentPage } from "./assistant/Console";
import Room from "./control/Room";
import { lazy, Suspense, type ComponentType } from "react";
import type { PageProps } from "./operations/shared";
import type { Screen } from "./api";
import Team from "./operations/Team";
import Overview from "./monitor/Overview";
import Studio from "./studio/Studio";
import Plugins from "./plugins/Plugins";
import { createRoot } from "react-dom/client";
import { RefreshCw, Inbox, LoaderCircle } from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
import "./operations/operations.css";
import Board from "./operations/Board";
import Rules from "./operations/Rules";
import { ActivityLog, Approvals } from "./operations/History";
import { useInbox } from "./useInbox";
import { Practice } from "./home/Examples";
import { WalkBar } from "./home/Walkthrough";
import { Navigation } from "./Navigation";
import Queue from "./Queue";
import CasePanel from "./CasePanel";
import WorkspacePage from "./WorkspacePage";

const sections = {
  control: Room,
  agents: lazy(() => import("./workbench/Agents")),
  datasets: lazy(() => import("./evaluate/Datasets")),
  experiments: lazy(() => import("./evaluate/Experiments")),
  developer: lazy(() => import("./developer/Developer")),
  fielddesk: lazy(() => import("./fielddesk/Desk")),
  pipelines: lazy(() => import("./pipelines/Pipelines")),
  home: lazy(() => import("./home/Workspace")),
  chat: lazy(() => import("./dialogue/Chat")),
  traces: lazy(() => import("./observe/Explorer")),
  knowledge: lazy(() => import("./workbench/Knowledge")),
  projects: lazy(() => import("./projects/Projects")),
  assistant: AgentPage,
  flows: lazy(() => import("./flows/Builder")),
  builds: lazy(() => import("./builds/Builds")),
  overview: Overview,
  board: Board,
  approvals: Approvals,
  rules: Rules,
  activity: ActivityLog,
  team: Team,
  plugins: Plugins,
  studio: Studio,
  connections: WorkspacePage,
  insights: WorkspacePage,
} satisfies Record<Exclude<Screen, "inbox">, ComponentType<PageProps>>;
function App() {
  const desk = useInbox();
  const { box, row, detail, view, pending, load, error, loading } = desk;
  const Section = view === "inbox" ? null : sections[view];
  return (
    <AgentProvider desk={desk}>
      <div className="app">
        <Navigation desk={desk} />
        <main>
          {box?.examples && <Practice />}
          {desk.walk && box?.personal && (
            <WalkBar desk={desk} walk={desk.walk} />
          )}

          {error && (
            <div role="alert">
              {error} <button onClick={() => location.reload()}>Reload</button>
              {!box && (
                <button onClick={() => location.assign("/")}>Open home</button>
              )}
            </div>
          )}
          {pending && (
            <button className="notice" onClick={() => load()}>
              <RefreshCw />
              New data available · Refresh to review
            </button>
          )}
          {!box && !error ? (
            <div className="empty">
              <LoaderCircle className="spin" />
              Opening workspace…
            </div>
          ) : (
            box &&
            (view === "inbox" ? (
              <div className={"desk" + (desk.mobile && row ? " focus" : "")}>
                <Queue desk={desk} />
                {row &&
                detail?.id === row.id &&
                detail.revision === row.revision ? (
                  <CasePanel
                    key={row.id}
                    row={row}
                    d={detail}
                    box={box}
                    refresh={() => load()}
                    back={desk.back}
                    jump={desk.jump}
                  />
                ) : (
                  <div className="empty placeholder">
                    <Inbox />
                    {loading || row ? (
                      "Retrieving evidence…"
                    ) : box.personal ? (
                      <>
                        <h3>Workspace inbox</h3>
                        <span>
                          {box.folders.all} total · {box.folders.mine} assigned
                          to you · {box.folders.review} need review
                        </span>
                        {box.folders.review > 0 && (
                          <button
                            onClick={() =>
                              desk.go("inbox", { status: "review" })
                            }
                          >
                            Inspect the review queue
                          </button>
                        )}
                        <button onClick={() => desk.go("approvals")}>
                          Review handoffs and receipts
                        </button>
                      </>
                    ) : (
                      "Choose a different view to inspect a handoff."
                    )}
                  </div>
                )}
              </div>
            ) : (
              Section && (
                <Suspense
                  fallback={
                    <div className="empty">
                      <LoaderCircle className="spin" />
                      Opening…
                    </div>
                  }
                >
                  <Section
                    desk={desk}
                    key={
                      view +
                      (view === "developer" ||
                      view === "traces" ||
                      view === "flows"
                        ? (desk.entry ?? "")
                        : "")
                    }
                  />
                </Suspense>
              )
            ))
          )}
        </main>
      </div>
    </AgentProvider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
