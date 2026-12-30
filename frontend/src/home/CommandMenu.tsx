import { useEffect, useState, useRef } from "react";
import { Command, CornerDownLeft, Search, ArrowUpRight } from "lucide-react";
import { screens, type Screen } from "../api";
import type { PageProps } from "../operations/shared";
import "./commands.css";
const catalog: [Screen, string, string?, string?][] = [
  ["home", "Workspace and recent activity"],
  [
    "home",
    "Guided walkthroughs of saved evidence and every tab",
    "tour",
    "Take a tour",
  ],
  ["projects", "Analyze a GitHub Actions build", "devops", "DevOps Copilot"],
  [
    "projects",
    "Classify a support request and draft a reply",
    "support",
    "Support desk",
  ],
  [
    "projects",
    "Extract an invoice and verify totals",
    "invoice",
    "Document intelligence",
  ],
  ["chat", "Chat with a saved assistant, inspect context and make a test case"],
  ["agents", "Create an agent, edit prompts and publish versions"],
  ["pipelines", "Chain agents and pause for approval"],
  ["knowledge", "Upload a handbook, search references"],
  ["traces", "Search runs and inspect the waterfall"],
  ["traces", "Track inference cost and tokens", "cost", "Cost & usage"],
  ["traces", "Flag answers and add notes", "review", "Review queue"],
  ["datasets", "Import labeled cases from JSON or CSV"],
  ["experiments", "Compare versions, run evaluations and export a report"],
  ["fielddesk", "Queue cases and verify receipts"],
  [
    "developer",
    "Python SDK, Node.js, API keys, MCP, n8n, LangChain and OpenTelemetry",
  ],
  [
    "developer",
    "Inspect API request IDs, replays and receipt reads",
    "requests",
    "Client requests",
  ],
  [
    "developer",
    "Inspect Python and OpenTelemetry spans",
    "spans",
    "App traces",
  ],
  [
    "developer",
    "Connect your own app and check AI output against trusted data",
    "connect",
    "Connect app",
  ],
  ["assistant", "Investigate with LangGraph and Gemini"],
  ["builds", "GitHub Actions, jobs and failures"],
  ["flows", "Design a workflow for incidents"],
  ["control", "Review automation health"],
  ["inbox", "Triage an enquiry", "all", "All enquiries"],
  ["inbox", "My unresolved cases", "mine", "Assigned to me"],
  ["inbox", "Results requiring attention", "review", "Needs review"],
  ["overview", "Follow each handoff"],
  ["insights", "Analyze outcomes"],
  ["rules", "Assign ownership"],
  ["board", "Manage incidents"],
  ["approvals", "Review drafts, receipts and pipeline checkpoints"],
  ["activity", "Workspace history"],
  ["studio", "Test synthetic scenarios"],
  ["plugins", "Explore connector support"],
  ["connections", "Manage sources"],
  ["team", "Inspect workspace access"],
];
export default function CommandMenu({ desk }: PageProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, update] = useState(""),
    [at, set] = useState(0);
  const rows = catalog.filter(([k, description, , name]) =>
    query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((s) =>
        [name, screens[k], description].join(" ").toLowerCase().includes(s),
      ),
  );
  function open() {
    update("");
    set(0);
    ref.current?.showModal();
    input.current?.focus();
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (ref.current?.open) ref.current.close();
        else if (!document.querySelector("dialog[open]")) open();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    ref.current
      ?.querySelector("[data-active=true]")
      ?.scrollIntoView({ block: "nearest" });
  }, [at, query]);
  function select(i: number) {
    if (!rows[i]) return;
    const [screen, , target] = rows[i];
    ref.current?.close();
    if (screen === "inbox") {
      desk.go("inbox", {
        status: target === "mine" || target === "review" ? target : "all",
      });
      return;
    }
    if (desk.view === screen && target) {
      location.assign("/?view=" + screen + "&focus=" + target);
      return;
    }
    if (target) desk.jump(screen, target);
    else desk.go(screen);
  }
  return (
    <>
      <button
        aria-label="Find a feature"
        className="plain command-toggle"
        onClick={open}
      >
        <Search /> <span>Jump to</span>
        <kbd>
          <Command />K
        </kbd>
      </button>
      <dialog
        ref={ref}
        aria-label="Find a feature"
        className="relay-command"
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target === input.current) {
            e.preventDefault();
            select(at);
          }
          if (rows.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            set(
              (at + (e.key === "ArrowDown" ? 1 : -1) + rows.length) %
                rows.length,
            );
            input.current?.focus();
          }
        }}
      >
        <div>
          <Search />
          <input
            aria-label="Search features"
            autoComplete="off"
            ref={input}
            placeholder="Search tasks, tools and integrations"
            value={query}
            onChange={(e) => {
              update(e.target.value);
              set(0);
            }}
          />
          <button onClick={() => ref.current?.close()}>Esc</button>
        </div>
        <section>
          {rows.map(([screen, description, target, title], i) => (
            <button
              key={screen + target}
              data-active={i === at}
              onClick={() => select(i)}
              onFocus={() => set(i)}
            >
              <span>
                <b>{title || screens[screen]}</b>
                <small>{description}</small>
              </span>
              {i === at ? <CornerDownLeft /> : <ArrowUpRight />}
            </button>
          ))}
          {!rows.length && <p>No features match this search.</p>}
        </section>
        <footer>↑ ↓ Navigate · Enter to open</footer>
      </dialog>
    </>
  );
}
