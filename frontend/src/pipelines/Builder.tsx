import { useState } from "react";
import {
  Plus,
  Save,
  Trash2,
  ArrowUp,
  ArrowDown,
  GitFork,
  UserRoundCheck,
} from "lucide-react";
import type { Revision } from "../workbench/shared";
import { kinds } from "../workbench/shared";
import { versionName } from "../evaluate/types";
import type { Pipeline, Rule, Stage } from "./types";
const fields = {
  assistant: ["answer", "citation"],
  invoice: ["invoice", "currency", "subtotal", "tax", "total"],
  support: ["category", "citation", "reply"],
  devops: [],
};
function rule(revision: number): Rule {
  return { revision, gate: "", equals: "", review: false };
}
export function Route({
  steps,
  done = 0,
  select,
}: {
  steps: Stage[];
  done?: number;
  select?: (n: number) => void;
}) {
  return (
    <div className="pipe-map" aria-label="Agent path">
      {steps.map((v, i) => {
        const content = (
          <>
            <small>
              {String(i + 1).padStart(2, "0")} · v{v.version}
            </small>
            <b>{v.agent}</b>
            <span>
              {v.gate && <GitFork />}
              {v.review && <UserRoundCheck />}
              {v.judge ? " + judge" : ""}
            </span>
          </>
        );
        const style = i < done ? "done" : i === done ? "next" : "";
        return select ? (
          <button className={style} key={i} onClick={() => select(i)}>
            {content}
          </button>
        ) : (
          <div key={i} className={style}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
export default function Builder({
  versions,
  seed,
  save,
  busy,
  cancel,
}: {
  versions: Revision[];
  seed?: Pipeline;
  save: (name: string, steps: Rule[]) => void;
  busy: boolean;
  cancel: () => void;
}) {
  const first = versions.filter((v) => v.project !== "devops"),
    next = first.filter((v) => v.project === "assistant");
  const [name, rename] = useState(seed ? seed.name + " copy" : "");
  const [rules, set] = useState<Rule[]>(
    () =>
      seed?.steps ?? [
        { ...rule(first[0].id), review: true },
        rule(next.find((x) => x.id !== first[0]?.id)?.id ?? next[0].id),
      ],
  );
  const [at, pick] = useState(0);
  const current = rules[at];
  const expanded = rules.map((r) => {
    const v = first.find((v) => v.id === r.revision);
    return {
      ...r,
      agent: v?.name ?? "Choose a version",
      version: v?.version ?? 0,
      project: v?.project ?? "",
      judge: v?.judge ?? false,
    };
  });
  const opts = at === 0 ? first : next;
  const rev = opts.find((v) => v.id === current.revision);
  function change(patch: Partial<Rule>) {
    set(rules.map((r, i) => (i === at ? { ...r, ...patch } : r)));
  }
  function move(to: number) {
    const reordered = rules.slice();
    [reordered[to], reordered[at]] = [reordered[at], reordered[to]];
    set(reordered);
    pick(to);
  }
  const invalid = expanded.some(
    (s, i) =>
      !s.version ||
      (i > 0 && s.project !== "assistant") ||
      (s.gate && !s.equals.trim()),
  );
  return (
    <div className="wb-stack">
      <section className="wb-card wb-stack">
        <label>
          Pipeline name
          <input
            placeholder="Ticket triage and reply review"
            maxLength={96}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        <Route steps={expanded} done={at} select={pick} />
        <div className="wb-row">
          <p>
            Select a step to configure it. The first step accepts text. Each
            later assistant sees the original input and the preceding answer.
          </p>
          <button
            disabled={rules.length >= 5}
            onClick={() => {
              set([...rules, rule(next[0].id)]);
              pick(rules.length);
            }}
          >
            <Plus />
            Add step
          </button>
        </div>
      </section>
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <h3>
            Step {at + 1} of {rules.length}
          </h3>
          <div className="wb-row">
            <button
              aria-label="Move step earlier"
              disabled={
                at === 0 || (at === 1 && expanded[0].project !== "assistant")
              }
              onClick={() => move(at - 1)}
            >
              <ArrowUp />
            </button>
            <button
              aria-label="Move step later"
              disabled={
                at === rules.length - 1 || expanded[at].project !== "assistant"
              }
              onClick={() => move(at + 1)}
            >
              <ArrowDown />
            </button>
            <button
              aria-label="Remove step"
              disabled={rules.length <= 2}
              onClick={() => {
                set(rules.filter((_, i) => i !== at));
                pick(0);
              }}
            >
              <Trash2 />
            </button>
          </div>
        </div>
        <label>
          Agent version
          <select
            aria-label="Step version"
            value={current.revision}
            onChange={(e) => change(rule(Number(e.target.value)))}
          >
            {!rev && <option value={current.revision}>Choose a version</option>}
            {opts.map((v) => (
              <option key={v.id} value={v.id}>
                {versionName(v)} · {kinds[v.project]}
              </option>
            ))}
          </select>
        </label>
        {rev && (
          <>
            <div className="wb-indent">
              <p>{rev.prompt}</p>
              <small>
                {rev.model || "Workspace model"} ·{" "}
                {rev.tools.join(", ") || "No tools"} ·{" "}
                {rev.judge ? "Judge enabled" : "Checks only"}
              </small>
            </div>
            <div className="wb-two">
              <label>
                Continue when
                <select
                  aria-label="Condition field"
                  value={current.gate}
                  onChange={(e) => change({ gate: e.target.value, equals: "" })}
                >
                  <option value="">All checks pass</option>
                  {[...fields[rev.project], ...rev.fields].map((k) => (
                    <option key={k} value={k}>
                      Checks pass and {k} equals
                    </option>
                  ))}
                </select>
              </label>
              {current.gate && (
                <label>
                  Expected value
                  <input
                    maxLength={100}
                    value={current.equals}
                    onChange={(e) => change({ equals: e.target.value })}
                  />
                </label>
              )}
            </div>
            <label className="wb-check">
              <input
                type="checkbox"
                checked={current.review}
                onChange={(e) => change({ review: e.target.checked })}
              />
              Pause for human review after this step
            </label>
          </>
        )}
        <p>
          A failed check or unmatched condition stops the pipeline. Approval
          only lets the pipeline continue. No customer messages or payments are
          sent.
        </p>
      </section>
      <div className="wb-row end">
        <button onClick={cancel}>Cancel</button>
        <button
          className="primary"
          disabled={invalid || busy || !name.trim()}
          onClick={() => save(name, rules)}
        >
          <Save />
          Save pipeline
        </button>
      </div>
    </div>
  );
}
