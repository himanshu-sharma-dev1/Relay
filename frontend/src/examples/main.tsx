import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowRight,
  RefreshCw,
  Plus,
  Import,
  Search,
  LoaderCircle,
  GitPullRequestArrow,
  FileScan,
  MailOpen,
} from "lucide-react";
import {
  appUrl,
  apps,
  describe,
  kinds,
  relay,
  status,
  type State,
  type Item,
} from "./contract";
import Detail, { Composer } from "./Detail";
import "@fontsource-variable/manrope";
import "@fontsource/ibm-plex-mono/400.css";
import "./apps.css";

async function request<T>(body?: object): Promise<T> {
  const response = await fetch(
    body ? "/api/action" : "/api/state",
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await response.json();
  if (!response.ok) throw Error(data.detail || "Check the app and try again.");
  return data;
}
function query() {
  return new URLSearchParams(location.search).get("case");
}
function message(e: unknown) {
  return e instanceof Error
    ? e.message
    : "The app could not retrieve this request.";
}
function App() {
  const [app, update] = useState<State>(),
    [notice, report] = useState(""),
    [key, select] = useState(query),
    [busy, wait] = useState(""),
    [tab, filter] = useState("All"),
    [search, find] = useState(""),
    [repo, scope] = useState("");
  const focus = useRef<HTMLDivElement>(null),
    picker = useRef<HTMLInputElement>(null);
  const refresh = useCallback(async () => {
    wait("refresh");
    report("");
    try {
      update(await request<State>());
    } catch (e) {
      report(message(e));
    } finally {
      wait("");
    }
  }, []);
  useEffect(() => {
    void refresh();
    const restore = () => {
      select(query());
      report("");
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [refresh]);
  useEffect(() => {
    if (app) document.title = apps[app.kind].name + " · Relay";
  }, [app?.kind]);
  function open(id: string | null, replace = false) {
    history[replace ? "replaceState" : "pushState"](
      null,
      "",
      id ? "?case=" + encodeURIComponent(id) : "/",
    );
    select(id);
    report("");
    if (!replace)
      requestAnimationFrame(() => {
        const top = focus.current;
        if (!top || !id) {
          window.scrollTo(0, 0);
          return;
        }
        if (top.getBoundingClientRect().top < 0 || window.innerWidth < 760)
          top.scrollIntoView({ block: "start" });
        top.focus({ preventScroll: true });
      });
  }
  if (!app)
    return (
      <div className="ex-start">
        {notice ? (
          <>
            <p role="alert">{notice}</p>
            <button onClick={refresh}>Try again</button>
          </>
        ) : (
          <>
            <LoaderCircle />
            Opening app…
          </>
        )}
      </div>
    );
  const { kind, items } = app,
    info = apps[kind],
    Icon = {
      support: MailOpen,
      devops: GitPullRequestArrow,
      invoice: FileScan,
    }[kind];
  const choices = Array.from(
    new Set(items.map((row) => row.meta.repo).filter(Boolean)),
  );
  const matches = (row: Item, t: string) =>
    t === "All" ||
    (t === "Held"
      ? ["held", "conflict", "stale", "rejected", "unknown"].includes(
          status(row) || "",
        )
      : t === "Review"
        ? ["review", "approved", "expired"].includes(status(row) || "")
        : t === "Saved"
          ? !!row.receipt
          : !row.result);
  const list = items.filter((r) => !repo || r.meta.repo === repo);
  const visible = list.filter(
    (r) =>
      matches(r, tab) &&
      [r.id, r.text, r.title, r.meta.sha, r.meta.repo, describe(r)]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const current = key ? items.find((x) => x.id === key) : items[0];
  const create = key === "_new" && kind !== "devops";
  async function act(op: string, more: Record<string, unknown> = {}) {
    if (busy) return;
    wait(op);
    report("");
    try {
      const item = await request<Item>({
        op,
        id: current?.id,
        version: current?.version,
        ...more,
      });
      update(await request<State>());
      if (["create", "import", "sync"].includes(op)) {
        filter("All");
        find("");
        scope("");
      }
      if (item.id !== key) open(item.id, create || !key);
      if (op === "collect" && !item.receipt)
        report(
          "Nothing collected. " +
            describe(item) +
            ". Open the review in Relay for details.",
        );
    } catch (e) {
      report(message(e));
    } finally {
      wait("");
    }
  }
  async function upload(file?: File) {
    if (!file) return;
    try {
      if (file.size > 85000) throw Error();
      const build = JSON.parse(await file.text());
      await act("import", { build });
    } catch {
      report("Select a JSON export from Build monitor up to 85 KB.");
    }
  }
  const disabled = !!busy;
  return (
    <>
      <header className="ex-header">
        <div className="ex-wrap ex-row">
          <a className="ex-logo" href={relay(app.port, "home")}>
            <span>
              <ArrowRight />
            </span>
            Relay<small> / Apps</small>
          </a>
          <nav>
            {kinds.map((k) => (
              <a
                key={k}
                aria-current={kind === k ? "page" : undefined}
                href={appUrl(k)}
              >
                {apps[k].short}
              </a>
            ))}
          </nav>
          <a className="ex-workspace" href={relay(app.port, "home")}>
            Workspace <ArrowUpRight />
          </a>
        </div>
      </header>
      <main className="ex-wrap" data-detail={!!key}>
        <section className="ex-hero">
          <div>
            <small>
              {app.recorded ? "PRACTICE · SCRIPTED RESPONSES" : "LOCAL CLIENT"}{" "}
              · {app.sdk} SDK · {app.connected ? "Key configured" : "Read only"}
            </small>
            <h1>
              <Icon />
              {info.name}
            </h1>
            <p>{info.purpose}</p>
          </div>
          <div className="ex-buttons">
            <button disabled={disabled || create} onClick={refresh}>
              <RefreshCw />
              Refresh
            </button>
            {kind === "devops" ? (
              <>
                {app.public_repo && (
                  <button onClick={() => act("sync")} disabled={disabled}>
                    Read {app.public_repo}
                  </button>
                )}
                <input
                  ref={picker}
                  type="file"
                  accept="application/json,.json"
                  hidden
                  aria-label="Build monitor export"
                  onChange={(e) => {
                    void upload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  className="ex-primary"
                  disabled={disabled}
                  onClick={() => picker.current?.click()}
                >
                  <Import />
                  Import build
                </button>
              </>
            ) : (
              <button
                className="ex-primary"
                disabled={disabled || create}
                onClick={() => open("_new")}
              >
                <Plus />
                New {info.type}
              </button>
            )}
          </div>
        </section>
        {notice && (
          <div role="alert">
            {notice}
            <button onClick={() => report("")}>Dismiss</button>
          </div>
        )}
        <div className="ex-grid" aria-busy={disabled}>
          <aside>
            <div className="ex-find">
              <label>
                <Search />
                <input
                  type="search"
                  placeholder={"Search " + info.type + "s"}
                  value={search}
                  onChange={(e) => find(e.target.value)}
                  aria-label={"Search " + info.type + "s"}
                />
              </label>
              {kind === "devops" && (
                <select
                  aria-label="Repository"
                  value={repo}
                  onChange={(e) => scope(e.target.value)}
                >
                  <option value="">All repositories</option>
                  {choices.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              )}
              <div className="ex-tabs">
                {["All", "Review", "Held", "Saved", "New"].map((t) => (
                  <button
                    key={t}
                    aria-pressed={t === tab}
                    onClick={() => filter(t)}
                  >
                    {t} <span>{list.filter((i) => matches(i, t)).length}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="ex-records">
              {visible.map((row) => (
                <button
                  key={row.id}
                  disabled={disabled}
                  aria-pressed={row.id === current?.id}
                  onClick={() => open(row.id)}
                >
                  <code>
                    {row.id} · v{row.version}
                  </code>
                  <b>{row.title}</b>
                  <em data-state={status(row)}>{describe(row)}</em>
                </button>
              ))}
              {!visible.length && (
                <div className="ex-card">
                  <p>No matching {info.type}s.</p>
                  <button
                    onClick={() => {
                      scope("");
                      filter("All");
                      find("");
                    }}
                  >
                    Reset filters
                  </button>
                </div>
              )}
            </div>
            {kind === "devops" && (
              <a
                href={relay(app.recorded ? 1654 : app.port, "builds")}
                target="_blank"
                rel="noreferrer"
              >
                Export from Build monitor <ArrowUpRight />
              </a>
            )}
          </aside>
          <div className="ex-detail" ref={focus} tabIndex={-1}>
            {create ? (
              <section className="ex-card">
                <h2>New {info.type}</h2>
                <Composer
                  app={app}
                  busy={busy}
                  act={act}
                  close={() => open(null)}
                />
              </section>
            ) : current ? (
              <Detail
                key={current.id + ":" + current.version}
                app={app}
                item={current}
                act={act}
                busy={busy}
                back={() => open(null)}
              />
            ) : (
              <section className="ex-card">
                <h2>Record unavailable</h2>
                <p>Choose a record in the current list.</p>
                <button onClick={() => open(null)}>Back to list</button>
              </section>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
