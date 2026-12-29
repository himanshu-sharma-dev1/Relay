import CommandMenu from "./home/CommandMenu";
import { Ask } from "./assistant/Console";
import { useEffect, useRef, useState } from "react";
import {
  Inbox,
  Waypoints,
  RadioTower,
  Database,
  PlugZap,
  MailOpen,
  Network,
  LayoutDashboard,
  MessagesSquare,
  ChartGantt,
  Workflow,
  Orbit,
  GitPullRequestArrow,
  Kanban,
  GitBranch,
  ShieldCheck,
  History,
  UserRound,
  Users,
  Check,
  ArrowUpRight,
  CircleDotDashed,
  ChartNoAxesCombined,
  Cable,
  Blocks,
  Bot,
  Library,
  FlaskConical,
  ChevronsUpDown,
  Sun,
  Moon,
  Keyboard,
  X,
  Menu,
  RefreshCw,
  RotateCcw,
  Beaker,
  LogOut,
  LockKeyhole,
  FileSpreadsheet,
  PanelsTopLeft,
} from "lucide-react";
import { csrf, labels, screens, title, type Filter } from "./api";
import { Brand } from "./Identity";
import Compare from "./Compare";
import type { Desk } from "./useInbox";

type Destination = [Exclude<keyof typeof screens, "inbox">, typeof Inbox];
const essentials: { title?: string; items: Destination[] }[] = [
  {
    items: [
      ["home", LayoutDashboard],
      ["projects", Blocks],
    ],
  },
  {
    title: "Build",
    items: [
      ["chat", MessagesSquare],
      ["agents", Bot],
    ],
  },
  {
    title: "Inspect",
    items: [
      ["traces", ChartGantt],
      ["experiments", FlaskConical],
    ],
  },
  {
    title: "Operate",
    items: [
      ["fielddesk", MailOpen],
      ["approvals", ShieldCheck],
      ["developer", PlugZap],
    ],
  },
];
const pinned = new Set(
  essentials.flatMap((group) => group.items.map(([name]) => name)),
);
const folders = [
  ["all", Inbox],
  ["mine", UserRound],
  ["review", CircleDotDashed],
] as const;
const commands = [
  ["⌘ / Ctrl + J", "Ask Relay"],
  ["/", "Search enquiries"],
  ["J", "Next enquiry"],
  ["K", "Previous enquiry"],
  ["Esc", "Return to inbox"],
  ["?", "Show shortcuts"],
];
export function Navigation({ desk }: { desk: Desk }) {
  const { box, view, criteria, go, load, switchData, loading } = desk;
  const [light, toggle] = useState(
    () => localStorage.getItem("relay-theme") === "light",
  );
  const [directory, setDirectory] = useState(
    () => localStorage.getItem("relay-navigation") === "all",
  );
  const compact = box?.personal && !directory && !desk.walk;
  const shortcuts = useRef<HTMLDialogElement>(null),
    drawer = useRef<HTMLDialogElement>(null),
    switcher = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    localStorage.setItem("relay-theme", light ? "light" : "dark");
  }, [light]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        document.querySelector("dialog[open]") ||
        (e.target instanceof Element &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      if (e.key === "?") {
        shortcuts.current?.showModal();
        return;
      }
      if (view !== "inbox" || !box) return;
      if (e.key === "/") {
        e.preventDefault();
        desk.back();
        const search =
          document.querySelector<HTMLInputElement>(".search input");
        if (search?.getClientRects().length) search.focus();
        else requestAnimationFrame(() => search?.focus());
      }
      if (e.key === "Escape") desk.back();
      if (["j", "k"].includes(e.key)) {
        const idx = box.rows.findIndex((r) => r.id === desk.row?.id);
        const to = box.rows[idx + (e.key === "j" ? 1 : -1)];
        if (to) {
          desk.open(to.id);
          requestAnimationFrame(() =>
            document
              .querySelector('.list [aria-current="true"]')
              ?.scrollIntoView({ block: "nearest" }),
          );
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [desk, view, box]);
  useEffect(() => {
    if (!box?.personal) return;
    document
      .querySelector('.sidebar .rail [aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [view, criteria.status, box?.personal, compact]);
  const demo = box?.role === "demo",
    snapshot = box?.role === "snapshot";
  const choose = (status: Filter) => {
    go("inbox", { status });
    drawer.current?.close();
  };
  const links = (items: Destination[]) =>
    items.map(([name, Icon]) => (
      <button
        key={name}
        aria-pressed={view === name}
        onClick={() => {
          go(name);
          drawer.current?.close();
        }}
      >
        <Icon />
        {screens[name]}
      </button>
    ));
  const nav = (
    <>
      <div className="side-brand">
        <Brand />
        <button
          className="plain close"
          aria-label="Close navigation"
          onClick={() => drawer.current?.close()}
        >
          <X />
        </button>
      </div>
      <button
        disabled={!box}
        className="workspace"
        aria-label={
          box?.workspaceId ? "Switch workspace" : "Workspace connections"
        }
        onClick={() => {
          drawer.current?.close();
          if (box?.workspaceId) switcher.current?.showModal();
          else go("connections");
        }}
      >
        <span className="work-icon">
          {demo ? (
            <Beaker />
          ) : snapshot ? (
            <FileSpreadsheet />
          ) : (
            <PanelsTopLeft />
          )}
        </span>
        <span>
          <b>{box?.workspace || "Opening…"}</b>
          <small>
            {!box
              ? "Workspace"
              : box.training
                ? "Training"
                : demo
                  ? "Sandbox"
                  : snapshot
                    ? "Read-only audit"
                    : box?.personal
                      ? "Private · local"
                      : "Integration"}
          </small>
        </span>
        <ChevronsUpDown />
      </button>
      {box?.personal && !desk.walk && (
        <div className="rail-mode" role="group" aria-label="Navigation layout">
          {["Essentials", "All tools"].map((label, i) => (
            <button
              key={label}
              aria-pressed={directory === (i === 1)}
              onClick={() => {
                setDirectory(i === 1);
                localStorage.setItem(
                  "relay-navigation",
                  i === 1 ? "all" : "compact",
                );
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <nav
        aria-label="Primary"
        className={"rail" + (box?.personal ? " private-rail" : "")}
      >
        {!box ? null : compact ? (
          <>
            {essentials.map(({ title, items }) => (
              <div key={items[0][0]} className="rail-group">
                {title && <h3>{title}</h3>}
                {links(items)}
              </div>
            ))}
            {(view === "inbox" || !pinned.has(view)) && (
              <>
                <h3>Also open</h3>
                {view === "inbox" ? (
                  <button
                    aria-pressed="true"
                    onClick={() => drawer.current?.close()}
                  >
                    <Inbox />
                    {labels[criteria.status]}
                  </button>
                ) : (
                  links([[view, ArrowUpRight]])
                )}
              </>
            )}
          </>
        ) : (
          <>
            {box?.personal && (
              <>
                {links([["home", LayoutDashboard]])}
                {links([["projects", Blocks]])}
                <h3>Build</h3>
                {links([
                  ["chat", MessagesSquare],
                  ["agents", Bot],
                  ["pipelines", Network],
                  ["knowledge", Library],
                  ["flows", Workflow],
                ])}
                <h3>Observe</h3>
                {links([
                  ["traces", ChartGantt],
                  ["assistant", Orbit],
                  ["builds", GitPullRequestArrow],
                ])}
                <h3>Evaluate</h3>
                {links([
                  ["datasets", Database],
                  ["experiments", FlaskConical],
                ])}
                <h3>Operate</h3>
                {links([["fielddesk", MailOpen]])}
                {links([["developer", PlugZap]])}
                <h3>Automation</h3>
                {links([
                  ["control", RadioTower],
                  ["overview", Waypoints],
                  ["insights", ChartNoAxesCombined],
                ])}
              </>
            )}
            {!box?.personal && (
              <>
                {links([
                  ["control", RadioTower],
                  ["builds", GitPullRequestArrow],
                  ["assistant", Orbit],
                  ["flows", Workflow],
                  ["overview", Waypoints],
                  ["insights", ChartNoAxesCombined],
                ])}
              </>
            )}
            <h3>Inbox</h3>
            {folders.map(([status, Icon]) => (
              <button
                key={status}
                aria-pressed={
                  view === "inbox" &&
                  (criteria.status === status ||
                    (status === "all" &&
                      !folders.some(([folder]) => folder === criteria.status)))
                }
                onClick={() => choose(status)}
              >
                <Icon />
                {labels[status]}
                <code>{box?.folders[status] ?? "–"}</code>
              </button>
            ))}
            <h3>Operations</h3>
            {links([
              ["board", Kanban],
              ["approvals", ShieldCheck],
              ["rules", GitBranch],
              ["activity", History],
            ])}
            <h3>Workspace</h3>
            {links([
              ["studio", FlaskConical],
              ["plugins", Blocks],
              ["connections", Cable],
              ["team", Users],
            ])}
          </>
        )}
      </nav>
      <div className="side-foot">
        {box && (
          <button
            className="monitor"
            onClick={() => {
              go(box.personal ? "builds" : "connections");
              drawer.current?.close();
            }}
          >
            <span className="between">
              <strong>
                {box.personal ? "GitHub Actions" : box.connection}
              </strong>
              <span className="dot" />
            </span>
            <small>
              {box.intelligence} ·{" "}
              {demo || box?.training
                ? "Fixtures"
                : snapshot
                  ? "Snapshot"
                  : "Read only"}
            </small>
          </button>
        )}
        <div className="profile">
          <span className="avatar">
            {box?.actor
              .split(" ")
              .map((p) => p[0])
              .join("")
              .slice(0, 2)
              .toUpperCase()}
          </span>
          <span>
            <strong>{box?.actor}</strong>
            <small>
              {demo ? "Demo session" : snapshot ? "Local session" : box?.role}
            </small>
          </span>
          {box && !demo && !snapshot ? (
            <form action="/accounts/logout/" method="post">
              <input type="hidden" name="csrfmiddlewaretoken" value={csrf()} />
              <button className="plain" title="Sign out" aria-label="Sign out">
                <LogOut />
              </button>
            </form>
          ) : (
            <LockKeyhole />
          )}
        </div>
      </div>
    </>
  );
  return (
    <>
      <aside className="sidebar">{nav}</aside>
      <dialog className="drawer" ref={drawer}>
        {nav}
      </dialog>
      <dialog ref={switcher} className="switcher">
        <div className="between">
          <h2>Switch workspace</h2>
          <button
            aria-label="Close switcher"
            className="plain"
            onClick={() => switcher.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>Your role and available actions follow the selected workspace.</p>
        {box?.workspaces.map((ws) => (
          <button
            className="choice"
            aria-current={ws.id === box.workspaceId}
            key={ws.id}
            onClick={() => {
              switcher.current?.close();
              if (ws.id !== box.workspaceId) location.assign("/?ws=" + ws.id);
            }}
          >
            <span>
              <b>{ws.name}</b>
              <small>{title(ws.role)}</small>
            </span>
            {ws.id === box.workspaceId ? <Check /> : <ArrowUpRight />}
          </button>
        ))}
      </dialog>
      <dialog ref={shortcuts}>
        <div className="between">
          <h2>Keyboard shortcuts</h2>
          <button
            className="plain"
            aria-label="Close shortcuts"
            onClick={() => shortcuts.current?.close()}
          >
            <X />
          </button>
        </div>
        {commands.map(([key, label]) => (
          <div key={key} className="shortcut between">
            <span>{label}</span>
            <kbd>{key}</kbd>
          </div>
        ))}
      </dialog>
      <header className="top">
        <div className="inline">
          <button
            className="plain menu"
            aria-label="Open navigation"
            onClick={() => {
              drawer.current?.showModal();
              drawer.current
                ?.querySelector('.rail [aria-pressed="true"]')
                ?.scrollIntoView({ block: "nearest" });
            }}
          >
            <Menu />
          </button>
          <span className="phone-brand">
            <Brand />
          </span>
          <h1>{view === "inbox" ? labels[criteria.status] : screens[view]}</h1>
          {view === "inbox" && box && (
            <code className="count">{box.total}</code>
          )}
        </div>
        <div className="inline utilities">
          {box?.personal && <CommandMenu desk={desk} />}
          {box && <Ask desk={desk} />}
          <button
            className="plain keys"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            onClick={() => shortcuts.current?.showModal()}
          >
            <Keyboard />
          </button>
          <button
            className="plain"
            aria-label={light ? "Dark theme" : "Light theme"}
            title="Change theme"
            onClick={() => toggle(!light)}
          >
            {light ? <Moon /> : <Sun />}
          </button>
          <button
            className="plain"
            aria-label="Refresh"
            title="Refresh"
            disabled={loading}
            onClick={() => load()}
          >
            <RefreshCw className={loading ? "spin" : ""} />
          </button>
          {demo && (
            <button
              className="reset"
              disabled={loading}
              aria-label="Reset demo"
              title="Reset demo"
              onClick={() => {
                if (confirm("Reset this sandbox and its review history?"))
                  switchData(true);
              }}
            >
              <RotateCcw />
              <span>Reset demo</span>
            </button>
          )}
          {box?.importEnabled && (
            <Compare
              key={box.role}
              snapshot={snapshot}
              changed={() => switchData()}
            />
          )}
        </div>
      </header>
    </>
  );
}
