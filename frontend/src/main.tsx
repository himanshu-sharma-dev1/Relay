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
import { Navigation } from "./Navigation";
import Queue from "./Queue";
import CasePanel from "./CasePanel";
import WorkspacePage from "./WorkspacePage";

function App() {
  const desk = useInbox();
  const { box, row, detail, view, pending, load, error, loading } = desk;
  return (
    <div className="app">
      <Navigation desk={desk} />
      <main>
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
                />
              ) : (
                <div className="empty placeholder">
                  <Inbox />
                  {loading || row
                    ? "Retrieving evidence…"
                    : "Choose a different view to inspect a handoff."}
                </div>
              )}
            </div>
          ) : view === "overview" ? (
            <Overview desk={desk} />
          ) : view === "plugins" ? (
            <Plugins desk={desk} />
          ) : view === "studio" ? (
            <Studio desk={desk} />
          ) : view === "team" ? (
            <Team desk={desk} />
          ) : view === "board" ? (
            <Board desk={desk} />
          ) : view === "rules" ? (
            <Rules desk={desk} />
          ) : view === "activity" ? (
            <ActivityLog desk={desk} />
          ) : view === "approvals" ? (
            <Approvals desk={desk} />
          ) : (
            <WorkspacePage desk={desk} key={view} />
          ))
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
