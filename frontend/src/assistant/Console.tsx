import { useRef, useEffect, useState, memo } from "react";
import {
  Maximize2,
  ArrowUpRight,
  FlaskConical,
  Plus,
  Sparkles,
  X,
  ArrowUp,
  Paperclip,
  SquareDashedMousePointer,
  ShieldCheck,
  ListTree,
  History,
  Radio,
  Lightbulb,
  Workflow,
  Orbit,
  GitFork,
  SearchCheck,
  ChartSpline,
  Activity,
  ScanLine,
  LoaderCircle,
} from "lucide-react";
import { stamp } from "../api";
import type { Desk } from "../useInbox";
import { useInvestigation, prompt } from "./useInvestigation";
import { Outcome } from "./Answer";
import Gemini from "./Gemini";
import "./agent.css";

const ribbons = Array.from({ length: 42 }, (_, i) => {
  const a = (i * Math.PI) / 42;
  return (
    Array.from({ length: 93 }, (_, p) => {
      const t = (p * Math.PI) / 46;
      const twist = Math.sin(3 * t + a * 2) * 6;
      const dx = 70 * Math.cos(t) + twist;
      const dy = 29 * Math.sin(t) + twist;
      const x = 100 + dx * Math.cos(a) - dy * Math.sin(a);
      const y = 100 + dx * Math.sin(a) + dy * Math.cos(a);
      return (p ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
    }).join("") + "Z"
  );
});
const Orb = memo(function Orb() {
  return (
    <div className="relay-orb" aria-hidden="true">
      <svg viewBox="0 0 200 200">
        <circle
          cx={100}
          cy={100}
          r={93}
          stroke="var(--strong)"
          strokeDasharray="1 6"
          fill="none"
        />
        <g className="silk" fill="none" strokeWidth=".9">
          {ribbons.map((path, i) => (
            <path
              key={i}
              d={path}
              stroke={
                i % 4 === 0 ? "var(--lime)" : i < 17 ? "#8d9aff" : "#65dbd3"
              }
              opacity={i % 4 === 0 ? 0.86 : 0.53}
            />
          ))}
        </g>
      </svg>
      <Orbit className="relay-core" />
    </div>
  );
});
function Composer() {
  const {
    question,
    set,
    mode,
    plan,
    run,
    active,
    catalog,
    target,
    pin,
    scripted,
    write,
  } = useInvestigation();
  const available = catalog?.available && write;
  return (
    <form
      className="ask-box"
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      {target && (
        <button
          type="button"
          className="pinned"
          title="Clear context"
          aria-label="Clear assistant context"
          disabled={active}
          onClick={() => pin(undefined)}
        >
          <Paperclip />
          <span>
            {target.kind === "case" ? "Enquiry" : "Build"} · {target.key}
          </span>
          <X />
        </button>
      )}
      <textarea
        aria-label="Question for Relay"
        maxLength={400}
        rows={2}
        placeholder={
          target
            ? "Ask about " + target.key + "…"
            : "Ask about handoffs, deadlines or build failures…"
        }
        value={question}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void run();
          }
        }}
      />
      <div className="between">
        <div className="model-switch">
          <button
            type="button"
            aria-pressed={mode === "guided"}
            disabled={active}
            onClick={() => plan("guided")}
            title="Use fixed evidence checks"
          >
            <ListTree />
            Guided
          </button>
          <button
            type="button"
            aria-pressed={mode === "hosted"}
            disabled={!available || active}
            title={
              available
                ? scripted
                  ? "Use the scripted example planner"
                  : "Send task and aggregate signals to Gemini"
                : "Set up Gemini to use hosted planning"
            }
            onClick={() => plan("hosted")}
          >
            <Sparkles />
            {scripted ? "Example" : "Gemini"}
          </button>
        </div>
        <button
          className="primary ask-now"
          disabled={active || !question.trim()}
          aria-label="Ask question"
        >
          {active ? <LoaderCircle className="spin" /> : <ArrowUp />}
        </button>
      </div>
    </form>
  );
}
function Welcome() {
  const { catalog, run, target, choices } = useInvestigation();
  const count = new Set(catalog?.recipes.flatMap((r) => r.tools)).size;
  return (
    <div className="agent-empty">
      <Orb />
      <h2>{target ? "Investigate " + target.key : "Ask Relay"}</h2>
      <p>
        {target
          ? "Check the evidence for this " +
            (target.kind === "case" ? "handoff" : "run") +
            " or ask about the whole workspace."
          : "Choose an investigation or ask a question about your workspace."}
      </p>
      <div className="capabilities">
        <span>
          <Workflow />
          LangGraph
        </span>
        <span>
          <ScanLine />
          {count || "…"} tools
        </span>
        <span>
          <ShieldCheck />
          Read only
        </span>
      </div>
      <div className="starter-list">
        {choices.map((id, i) => {
          const Icon = [SearchCheck, Activity, ChartSpline][i];
          return (
            <button key={id} onClick={() => run({ intent: id })}>
              <Icon />
              {prompt(id)}
              <ArrowUpRight />
            </button>
          );
        })}
      </div>
    </div>
  );
}
function Thinking() {
  const { mode, scripted } = useInvestigation();
  return (
    <div className="agent-thinking" role="status">
      <Orb />
      <span>
        {mode === "hosted"
          ? scripted
            ? "Checking the practice evidence…"
            : "Checking evidence with the Gemini planner…"
          : "Reading workspace evidence…"}
      </span>
    </div>
  );
}
function Workbench({ desk }: { desk: Desk }) {
  const { result, error, active, asked, reset, run, target, close } =
    useInvestigation();
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [result, active]);
  return (
    <div className="workbench">
      <div className="evidence-scroll" ref={scroller}>
        {error && (
          <p role="alert">
            {error}
            <button onClick={reset}>Start over</button>
          </p>
        )}
        {asked && <div className="operator-message">{asked}</div>}
        {active ? (
          <Thinking />
        ) : result ? (
          <>
            <Outcome data={result} />
            <div className="follow-up">
              <button onClick={reset}>
                <Plus />
                New investigation
              </button>
              {target?.kind === "case" && result.intent !== "safety" && (
                <button onClick={() => run({ intent: "safety" })}>
                  Check retry safety
                </button>
              )}
              {target?.kind === "build" && result.intent !== "runtimes" && (
                <button onClick={() => run({ intent: "runtimes" })}>
                  Compare runtime
                </button>
              )}
              {result.intent === "silent" && (
                <button
                  onClick={() => {
                    close();
                    desk.go("inbox", {
                      status: "review",
                      q: "attempt:success",
                    });
                  }}
                >
                  Review queue
                </button>
              )}
            </div>
          </>
        ) : (
          !error && <Welcome />
        )}
      </div>
      <div className="compose-foot">
        <Composer />
        <small>
          Answers use saved evidence. Review the source before acting.
        </small>
      </div>
    </div>
  );
}
function Library({ desk }: { desk: Desk }) {
  const { catalog, run, active, result, target, write } = useInvestigation();
  const [selected, choose] = useState<boolean>();
  const history = catalog?.history || [];
  const library = selected ?? (!!desk.box?.personal && history.length > 0);
  const recipes = catalog?.recipes ?? [];
  return (
    <aside className="agent-library">
      <div className="engine-card">
        <h3>
          <span className="engine-icon">
            <Workflow />
          </span>
          Investigation engine
        </h3>
        <div>
          <span>Runtime</span>
          <b>LangGraph</b>
        </div>
        <div>
          <span>Toolkit</span>
          <b>LangChain Core</b>
        </div>
        <div>
          <span>{desk.box?.examples ? "Practice" : "Gemini"}</span>
          <b>
            {!catalog
              ? "Checking…"
              : catalog.available
                ? result?.fallback
                  ? "Fallback"
                  : result?.mode === "hosted"
                    ? "Responded"
                    : "Configured"
                : "Key required"}
          </b>
        </div>
        {desk.box?.examples ? (
          <small>Recorded examples only</small>
        ) : (
          write && <Gemini personal={desk.box!.personal} />
        )}
      </div>
      <div className="book-tabs">
        <button aria-pressed={!library} onClick={() => choose(false)}>
          <FlaskConical />
          Recipes
        </button>
        <button aria-pressed={library} onClick={() => choose(true)}>
          <History />
          History{" "}
          {desk.box?.personal && catalog && <small>({history.length})</small>}
        </button>
      </div>
      <section className="agent-list">
        {library ? (
          <>
            {history.length === 0 && (
              <p>
                {write
                  ? "Completed investigations will appear here."
                  : "This read-only session does not save investigations."}
              </p>
            )}
            {history.map((h) => (
              <button
                key={h.id}
                disabled={active}
                onClick={() => run({ id: h.id })}
                aria-pressed={result?.id === h.id}
              >
                <div>
                  <b>{h.title}</b>
                  <small>
                    {stamp(h.created)} · {h.mode}
                  </small>
                </div>
                <code>{h.ms}ms</code>
              </button>
            ))}
          </>
        ) : (
          <>
            {recipes.map((r) => {
              const pipeline = ["build", "builds", "runtimes"].includes(r.key);
              const needs =
                ["safety", "case"].includes(r.key) && target?.kind !== "case";
              const Icon = pipeline
                ? GitFork
                : needs
                  ? SquareDashedMousePointer
                  : Lightbulb;
              return (
                <button
                  key={r.key}
                  disabled={active}
                  aria-label={
                    needs ? "Choose enquiry for " + r.name : "Run " + r.name
                  }
                  onClick={() => {
                    if (needs) desk.go("inbox", {});
                    else if (pipeline && !catalog?.builds) desk.go("builds");
                    else run({ intent: r.key });
                  }}
                >
                  <Icon />
                  <div>
                    <b>{r.name}</b>
                    <small>
                      {needs
                        ? "Select an enquiry and use Ask Relay"
                        : pipeline && !catalog?.builds
                          ? "Connect GitHub Actions"
                          : r.tools.length + " available tools"}
                    </small>
                  </div>
                  <ArrowUpRight />
                </button>
              );
            })}
          </>
        )}
      </section>
    </aside>
  );
}
export function AgentPage({ desk }: { desk: Desk }) {
  const { active, reset } = useInvestigation();
  return (
    <div className="workspace-page agents-page">
      <div className="lab-bound">
        <div className="between agent-top">
          <div>
            <small>
              <Radio /> {desk.box?.workspace}
            </small>
            <h2>Investigation workspace</h2>
          </div>
          <button disabled={active} onClick={reset}>
            <Plus />
            New
          </button>
        </div>
        <div className="agent-split">
          <Workbench desk={desk} />
          <Library desk={desk} />
        </div>
      </div>
    </div>
  );
}
export function Ask({ desk }: { desk: Desk }) {
  const { launch, modal, close, open, reset, active, page } =
    useInvestigation();
  return (
    <>
      <button
        className="plain ask-trigger"
        aria-label="Ask Relay"
        title="Ask Relay (⌘ / Ctrl + J)"
        onClick={launch}
      >
        <Sparkles />
        <span>Ask Relay</span>
      </button>
      <dialog ref={modal} className="agent-dock" onClose={close}>
        {open && !page && (
          <div className="dock-content">
            <header className="between">
              <h2>
                <Sparkles />
                Ask Relay
              </h2>
              <div className="inline">
                <button
                  className="plain"
                  disabled={active}
                  aria-label="New investigation"
                  onClick={reset}
                >
                  <Plus />
                </button>
                <button
                  className="plain"
                  aria-label="Open Agent lab"
                  onClick={() => {
                    close();
                    desk.go("assistant");
                  }}
                >
                  <Maximize2 />
                </button>
                <button
                  className="plain"
                  aria-label="Close assistant"
                  onClick={close}
                >
                  <X />
                </button>
              </div>
            </header>
            <Workbench desk={desk} />
          </div>
        )}
      </dialog>
    </>
  );
}
