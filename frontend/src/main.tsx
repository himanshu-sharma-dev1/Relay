import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ChevronRight,
  CheckCircle2,
  Clock3,
  CircleHelp,
  Inbox as Tray,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Beaker,
  RefreshCw,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
import { api, review, title, type Inbox, type Detail, type Row } from "./api";
import CasePanel from "./CasePanel";

const filters = [
  ["All enquiries", Tray, (_: Row) => true],
  ["Needs review", ShieldAlert, review],
  ["Verified", CheckCircle2, (r: Row) => r.status === "verified"],
  ["Pending", Clock3, (r: Row) => r.status === "pending"],
  ["Unknown", CircleHelp, (r: Row) => r.status === "unknown"],
] as const;
const params = new URLSearchParams(location.search);
function App() {
  const [box, setBox] = useState<Inbox>(),
    [d, setDetail] = useState<Detail>(),
    [error, setError] = useState(""),
    [query, setQuery] = useState(params.get("q") || ""),
    [filter, setFilter] = useState(
      Math.max(
        0,
        filters.findIndex(([label]) => label === params.get("filter")),
      ),
    ),
    [selected, select] = useState(Number(params.get("id"))),
    [mobile, show] = useState(false),
    [loading, setLoading] = useState(false);
  const sequence = useRef(0);
  const rows =
    box?.rows.filter(
      (r) =>
        filters[filter][2](r) &&
        [r.key, r.scenario, r.status, r.branch, r.reason]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    ) ?? [];
  const row =
    rows.find((r) => r.id === selected) ||
    rows.find((r) => r.scenario === "no-owner") ||
    rows[0];
  async function load(reset = false) {
    const id = ++sequence.current;
    setLoading(true);
    try {
      if (reset) await api("demo/runs", {});
      let data = await api<Inbox>("outcomes");
      if (data.initialize) {
        await api("demo/runs", {});
        data = await api("outcomes");
      }
      if (id !== sequence.current) return;
      if (reset) {
        setFilter(0);
        setQuery("");
        select(0);
        show(false);
      }
      setBox(data);
      setError("");
    } catch (e) {
      setError(String(e));
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }
  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 20000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!box) return;
    if (row && selected !== row.id) select(row.id);
    const p = new URLSearchParams();
    if (row) p.set("id", String(row.id));
    if (filter) p.set("filter", filters[filter][0]);
    if (query) p.set("q", query);
    history.replaceState({}, "", location.pathname + "?" + p);
  }, [filter, query, row?.id, box]);
  useEffect(() => {
    let active = true;
    if (row)
      api<Detail>("incidents/" + row.id)
        .then((v) => {
          if (active) setDetail(v);
        })
        .catch((e) => {
          if (active) setError(String(e));
        });
    return () => {
      active = false;
    };
  }, [row]);
  return (
    <>
      <header>
        <div className="wrap bar">
          <div className="inline">
            <span className="mark">
              <Activity />
            </span>
            <b>Relay</b>
            <span className="separator">/</span>
            <span className="org">{box?.workspace}</span>
          </div>
          <div className="inline">
            {box?.role === "demo" ? (
              <>
                <span className="demo">
                  <Beaker />
                  Sandbox
                </span>
                <button
                  disabled={loading}
                  onClick={() => {
                    if (
                      confirm(
                        "Reset only this demo session and its review history?",
                      )
                    )
                      load(true);
                  }}
                >
                  <RotateCcw />
                  Reset demo
                </button>
              </>
            ) : (
              box && (
                <form action="/accounts/logout/" method="post">
                  <input
                    type="hidden"
                    name="csrfmiddlewaretoken"
                    value={
                      document.cookie.split("csrftoken=")[1]?.split(";")[0]
                    }
                  />
                  <button>Sign out</button>
                </form>
              )
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="between heading">
          <div>
            <span className="eyebrow">OPERATIONS / HANDOFFS</span>
            <h1>Enquiry inbox</h1>
          </div>
          <button onClick={() => load()} disabled={loading}>
            <RefreshCw />
            {loading ? "Syncing…" : "Refresh"}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {box && (
          <>
            <div className="summary">
              {filters.map(([label, Icon, fn], idx) => (
                <button
                  key={label}
                  aria-pressed={idx === filter}
                  onClick={() => {
                    setFilter(idx);
                    setQuery("");
                    select(0);
                    show(false);
                  }}
                >
                  <span>
                    <Icon />
                    {label}
                  </span>
                  <b>{box.rows.filter(fn).length}</b>
                </button>
              ))}
            </div>
            <div className={"desk " + (mobile && row ? "focus" : "")}>
              <aside>
                <div className="search">
                  <Search />
                  <input
                    type="search"
                    aria-label="Search enquiries"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      select(0);
                    }}
                    placeholder="Search ID, branch or outcome"
                  />
                </div>
                <div className="between listtitle">
                  <SlidersHorizontal /> {filters[filter][0]}{" "}
                  <code>
                    {rows.length} / {box.total}
                  </code>
                </div>
                <div className="list">
                  {rows.map((r) => (
                    <button
                      key={r.id}
                      aria-current={row?.id === r.id}
                      onClick={() => {
                        select(r.id);
                        show(true);
                      }}
                    >
                      <div className="between">
                        <code>{r.key}</code>
                        <span className={"tag " + r.status}>
                          {title(r.status)}
                        </span>
                      </div>
                      <strong>{title(r.scenario || r.branch)}</strong>
                      <small>{r.reason}</small>
                      <ChevronRight className="chev" />
                    </button>
                  ))}
                  {!row && (
                    <p className="empty">
                      No matching enquiries. Try another filter.
                    </p>
                  )}
                </div>
              </aside>
              {row && row.id === d?.id && row.revision === d.revision ? (
                <CasePanel
                  key={row.id}
                  row={row}
                  d={d}
                  role={box.role}
                  refresh={() => load()}
                  back={() => show(false)}
                />
              ) : (
                <div className="empty">
                  {row
                    ? "Loading evidence…"
                    : "Select a different view to see evidence."}
                </div>
              )}
            </div>
            <div className="between footnote">
              <span>
                {box.role === "demo"
                  ? "Synthetic records · Frozen scenario clocks"
                  : "Latest 200 records"}{" "}
                · {box.actor}
              </span>
              <span>Relay / v0.1</span>
            </div>
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
