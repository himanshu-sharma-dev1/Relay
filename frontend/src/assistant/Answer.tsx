import { useState } from "react";
import {
  ArrowUpRight,
  Clipboard,
  Check,
  ChevronRight,
  FolderClock,
  Cpu,
  FileCheck2,
  MessageCircleQuestion,
  Timer,
  TriangleAlert,
  GitFork,
  BarChart3,
  ScrollText,
  Download,
  Waypoints,
} from "lucide-react";
import { stamp } from "../api";
import { useInvestigation, type Result, type Step } from "./useInvestigation";

function Evidence({ step, index }: { step: Step; index: number }) {
  const { navigate } = useInvestigation();
  const Icon =
    step.tool.includes("build") || step.tool === "inspect_jobs"
      ? GitFork
      : step.metrics.length
        ? BarChart3
        : FileCheck2;
  return (
    <article className="finding">
      <div className="finding-mark">
        <Icon />
      </div>
      <div className="finding-body">
        <div className="between">
          <h4>{step.title}</h4>
          <code>[{index + 1}]</code>
        </div>
        <p>{step.text}</p>
        {step.metrics.length > 0 && (
          <div className="readouts">
            {step.metrics.map((m) => (
              <span key={m.label}>
                {m.label}
                <b>{m.value}</b>
              </span>
            ))}
          </div>
        )}
        {step.links.length > 0 && (
          <div className="source-links">
            {step.links.map((l) => (
              <button
                key={l.kind + "-" + (l.id || l.key)}
                onClick={() => navigate(l)}
                title={l.detail}
                aria-label={"Open evidence " + l.key}
              >
                <span>{l.key}</span>
                <small>{l.detail}</small>
                <ArrowUpRight />
              </button>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
function Trace({ data }: { data: Result }) {
  const rows = data.trace;
  const ceiling = Math.max(1, ...rows.map((r) => r.ms));
  return (
    <details className="tool-log">
      <summary>
        <ChevronRight />
        Execution trace<span>{rows.length} tools</span>
      </summary>
      <ol>
        {rows.map((r, i) => (
          <li key={r.tool}>
            <code>{i + 1}</code>
            <div>
              <b>{r.tool}</b>
              <div>
                <i
                  style={{ width: Math.max(1, (r.ms / ceiling) * 100) + "%" }}
                />
              </div>
            </div>
            <small>{r.ms} ms</small>
          </li>
        ))}
      </ol>
      <p>
        Tool timings exclude orchestration.{" "}
        {data.planningMs != null
          ? "Planner · " + data.planningMs + " ms. "
          : ""}
        {data.provider
          ? data.provider +
            " · " +
            data.model +
            " · " +
            data.tokens +
            " reported tokens."
          : "No remote model call."}
      </p>
    </details>
  );
}
function exportTrace(data: Result) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "relay-investigation-" + (data.id || "view") + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function Outcome({ data }: { data: Result }) {
  const { scripted } = useInvestigation();
  const [copied, tick] = useState(false),
    [failed, fail] = useState(false);
  const brief = [
    data.title,
    ...data.trace.map(
      (s, i) =>
        "[" +
        (i + 1) +
        "] " +
        s.text +
        (s.links.length
          ? " (" + s.links.map((l) => l.key).join(", ") + ")"
          : ""),
    ),
    data.guidance,
  ].join("\n");
  return (
    <div className="agent-result">
      <header className="answer-heading">
        <h3>{data.title}</h3>
        <div className="answer-actions">
          <button
            className="plain"
            title="Copy brief"
            aria-label="Copy investigation"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(brief);
                tick(true);
                setTimeout(() => tick(false), 1600);
              } catch {
                fail(true);
              }
            }}
          >
            {copied ? <Check /> : <Clipboard />}
          </button>
          <button
            className="plain"
            title="Export trace"
            aria-label="Export trace"
            onClick={() => exportTrace(data)}
          >
            <Download />
          </button>
        </div>
      </header>
      {failed && (
        <textarea
          readOnly
          value={brief}
          aria-label="Investigation for copying"
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      <div className="tool-stats">
        <span>
          <Waypoints />
          {data.runtime}
        </span>
        <span>
          <Cpu />
          {data.mode === "hosted"
            ? scripted
              ? "Scripted planner"
              : "Gemini planner"
            : data.mode === "guided"
              ? "Guided"
              : "Guided fallback"}
        </span>
        <span>
          <Timer />
          {data.ms} ms
        </span>
        {data.created && (
          <span>
            <FolderClock />
            {stamp(data.created)}
          </span>
        )}
      </div>
      {data.fallback && (
        <p className="agent-fallback">
          <TriangleAlert />
          {data.fallback} Evidence checks completed without model guidance.
        </p>
      )}
      <div className="findings">
        {data.trace.map((s, i) => (
          <Evidence key={s.tool} step={s} index={i} />
        ))}
      </div>
      {data.question && (
        <p className="agent-check">
          <MessageCircleQuestion />
          <span>
            <small>
              {scripted ? "Example follow-up" : "Gemini suggests asking"}
            </small>
            {data.question}
          </span>
        </p>
      )}
      <p className="agent-check">
        <ScrollText />
        {data.guidance}
      </p>
      <Trace data={data} />
    </div>
  );
}
