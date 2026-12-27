import { createRoot } from "react-dom/client";
import { RefreshCw, Inbox, LoaderCircle } from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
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
          ) : (
            <WorkspacePage desk={desk} key={view} />
          ))
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
