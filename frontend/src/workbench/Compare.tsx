import { useState } from "react";
import { FlaskConical, ArrowLeftRight } from "lucide-react";
import type { PageProps } from "../operations/shared";
import type { Agent, Revision, Source } from "./shared";
import { PairedRun } from "./Playground";
import "./prompts.css";

export function words(a: string, b: string) {
  const left = a.split(/(\s+)/),
    right = b.split(/(\s+)/);
  const common = Array.from(
    { length: left.length + 1 },
    () => new Uint16Array(right.length + 1),
  );
  for (let i = 1; i <= left.length; i++) {
    for (let j = 1; j <= right.length; j++)
      common[i][j] =
        left[i - 1] === right[j - 1]
          ? common[i - 1][j - 1] + 1
          : Math.max(common[i - 1][j], common[i][j - 1]);
  }
  const sameLeft = new Set<number>(),
    sameRight = new Set<number>();
  let i = left.length,
    j = right.length;
  while (i && j) {
    if (left[i - 1] === right[j - 1]) {
      sameLeft.add(--i);
      sameRight.add(--j);
    } else if (common[i - 1][j] >= common[i][j - 1]) i--;
    else j--;
  }
  function render(tokens: string[], same: Set<number>, added: boolean) {
    return tokens.map((s, n) =>
      same.has(n) || !s.trim() ? (
        s
      ) : added ? (
        <ins key={n}>{s}</ins>
      ) : (
        <del key={n}>{s}</del>
      ),
    );
  }
  return [render(left, sameLeft, false), render(right, sameRight, true)];
}
function fields(v: Revision, docs: Source[]) {
  return {
    Generation: v.model || "Workspace default",
    Judge: v.judge ? v.judge_model || v.model || "Workspace default" : "Off",
    Rubric: v.judge ? v.rubric || "Default rubric" : "—",
    Variables: v.template
      ? Object.entries(v.template.values)
          .map(([k, t]) => k + " = " + JSON.stringify(t))
          .join(" · ")
      : "—",
    "Read tools": v.tools.join(" · ") || "None",
    References:
      v.documents
        .map((id) => docs.find((d) => d.id === id)?.title || "D" + id)
        .join(" · ") || "None",
    "Extra fields": v.fields.join(" · ") || "None",
  };
}
export default function Compare({
  desk,
  agent,
  current,
  docs,
}: { agent: Agent; current: Revision; docs: Source[] } & PageProps) {
  const [pick, select] = useState([
    agent.versions.find((v) => v.id !== current.id)?.id,
    current.id,
  ]);
  const [a, b] = pick.map((n) => agent.versions.find((v) => v.id === n));
  if (!a || !b)
    return (
      <div className="wb-card wb-empty">
        <ArrowLeftRight />
        <h3>Save a second version</h3>
        <p>
          Edit the instructions or model in Compose, then save a version to see
          what changed.
        </p>
      </div>
    );
  const text = words(a.prompt, b.prompt);
  const first = fields(a, docs),
    second = fields(b, docs);
  const where = (Object.keys(first) as (keyof typeof first)[]).filter(
    (k) => first[k] !== second[k],
  );
  function choose(i: number, n: number) {
    const next = [...pick];
    if (next[1 - i] === n) next[1 - i] = next[i];
    next[i] = n;
    select(next);
  }
  return (
    <section className="wb-card wb-stack compare-prompts">
      <div className="wb-row">
        <h3>Compare versions</h3>
        <button onClick={() => select([...pick].reverse())}>
          <ArrowLeftRight />
          Swap sides
        </button>
      </div>
      <p>
        Removed words are crossed out. Added words are underlined. Each version
        keeps its original instructions.
      </p>
      <div className="wb-two">
        {[a, b].map((v, i) => (
          <article key={v.id} className="wb-indent">
            <label>
              {i ? "B · Candidate" : "A · Baseline"}
              <select
                aria-label={i ? "Compare candidate" : "Compare baseline"}
                value={v.id}
                onChange={(e) => choose(i, Number(e.target.value))}
              >
                {agent.versions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · v{s.version}
                    {s.id === agent.published ? " · Published" : ""}
                  </option>
                ))}
              </select>
            </label>
            {v.note && <small>{v.note}</small>}
            <p className="prompt-render">{text[i]}</p>
            {v.template && (
              <details>
                <summary>Source template</summary>
                <pre>{v.template.source}</pre>
              </details>
            )}
          </article>
        ))}
      </div>
      <h3>Configuration changes</h3>
      {where.length ? (
        where.map((k) => (
          <div key={k} className="prompt-change">
            <b>{k}</b>
            <span>A · {first[k]}</span>
            <span>B · {second[k]}</span>
          </div>
        ))
      ) : (
        <p>Same model settings, variables, sources, tools and output fields.</p>
      )}
      <PairedRun key={a.id + "-" + b.id} desk={desk} a={a} b={b} />
      <div className="wb-row">
        <small>Use a labeled dataset to measure the difference.</small>
        <button
          className="primary"
          onClick={() => desk.jump("experiments", "pair-" + a.id + "-" + b.id)}
        >
          <FlaskConical />
          Test these versions
        </button>
      </div>
    </section>
  );
}
