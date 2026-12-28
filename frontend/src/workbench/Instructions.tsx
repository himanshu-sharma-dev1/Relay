import { Braces, Type } from "lucide-react";
import type { Definition, Template } from "./shared";
const slot = /\{\{([a-z][a-z0-9_]{0,31})\}\}/g;
function preview(t: Template) {
  const names = [...new Set([...t.source.matchAll(slot)].map((m) => m[1]))];
  const plain = t.source.replace(slot, "");
  const invalid =
    plain.includes("{{") ||
    plain.includes("}}") ||
    names.length > 8 ||
    names.some((n) => ["constructor", "prototype"].includes(n));
  const inputs = names
    .filter((n) => n !== "constructor" && n !== "prototype")
    .slice(0, 8);
  const values = Object.fromEntries(
    inputs.map((n) => [n, Object.hasOwn(t.values, n) ? t.values[n] : ""]),
  );
  const rendered = t.source
    .replace(slot, (_, key) => String(values[key] ?? ""))
    .trim();
  const problem = invalid
    ? "Use up to eight lowercase names in double braces."
    : !names.length
      ? "Add a variable such as {{tone}}, or switch to plain text."
      : Object.values(values).some((v) =>
            typeof v === "number"
              ? !Number.isSafeInteger(v) || Math.abs(v) > 999999
              : !v.trim(),
          )
        ? "Set each value. Integers can have up to six digits."
        : rendered.length > 1200
          ? "Shorten the rendered instructions to 1,200 characters."
          : "";
  return {
    prompt: problem ? "" : rendered,
    problem,
    template: { source: t.source, values },
  };
}
export default function Instructions({
  draft,
  change,
}: {
  draft: Definition;
  change: (d: Partial<Definition>) => void;
}) {
  const t = draft.template;
  function update(t: Template) {
    const { prompt, template } = preview(t);
    change({ prompt, template });
  }
  if (!t)
    return (
      <div className="wb-stack">
        <label>
          System instructions
          <textarea
            rows={5}
            maxLength={1200}
            value={draft.prompt}
            onChange={(e) => change({ prompt: e.target.value })}
          />
        </label>
        <div className="wb-row">
          <small>{draft.prompt.length} / 1200 characters</small>
          <button onClick={() => update({ source: draft.prompt, values: {} })}>
            <Braces />
            Use variables
          </button>
        </div>
      </div>
    );
  const { problem } = preview(t);
  const set = (key: string, value: string | number) =>
    update({ ...t, values: { ...t.values, [key]: value } });
  return (
    <section className="wb-stack">
      <div className="wb-row">
        <b>Instruction template</b>
        <button
          onClick={() =>
            change({ template: undefined, prompt: draft.prompt || t.source })
          }
        >
          <Type />
          Use plain text
        </button>
      </div>
      <p>
        Write variables like <code>{"{{tone}}"}</code>. Each version saves its
        values. Keep private customer information in the separate task input.
      </p>
      <label>
        Template text
        <textarea
          rows={4}
          maxLength={1200}
          value={t.source}
          onChange={(e) => update({ ...t, source: e.target.value })}
        />
      </label>
      <div className="wb-row start">
        <button
          disabled={t.source.length > 1135 || Object.keys(t.values).length > 6}
          onClick={() =>
            update({
              source: (
                t.source +
                " Use a {{tone}} tone in up to {{sentences}} sentences."
              ).trim(),
              values: { tone: "friendly", sentences: 2, ...t.values },
            })
          }
        >
          Add tone and length
        </button>
      </div>
      {Object.entries(t.values).map(([key, v]) => (
        <div className="prompt-variable" key={key}>
          <code>{key}</code>
          <select
            aria-label={key + " type"}
            value={typeof v}
            onChange={(e) =>
              set(key, e.target.value === "number" ? 1 : String(v))
            }
          >
            <option value="string">Text</option>
            <option value="number">Integer</option>
          </select>
          {typeof v === "number" ? (
            <input
              type="number"
              aria-label={key + " value"}
              value={Number.isNaN(v) ? "" : v}
              step={1}
              min={-999999}
              max={999999}
              onChange={(e) => set(key, e.target.valueAsNumber)}
            />
          ) : (
            <input
              aria-label={key + " value"}
              value={v}
              maxLength={240}
              onChange={(e) => set(key, e.target.value)}
            />
          )}
        </div>
      ))}
      <div className="wb-indent" aria-live="polite">
        <small>Rendered instructions</small>
        {problem ? (
          <p>{problem}</p>
        ) : (
          <p className="prompt-render">{draft.prompt}</p>
        )}
      </div>
    </section>
  );
}
