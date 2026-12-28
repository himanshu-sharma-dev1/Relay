import { useState } from "react";
import {
  ArrowRight,
  Pause,
  Play,
  Plus,
  ScanSearch,
  GitBranch,
} from "lucide-react";
import { title } from "../api";
import { useData, Page, mutable, type PageProps } from "./shared";
import { priorities } from "./Board";

const empty = {
  name: "",
  outcome: "mismatch",
  branch: "",
  priority: "high",
  tag: "",
  minutes: 30,
  owner: "",
};
type Rule = typeof empty & { id: number; version: number; enabled: boolean };
type Preview = { count: number; examples: string[] };
export default function Rules({ desk }: PageProps) {
  const { data, busy, error, post } = useData<{
    operators: string[];
    rules: Rule[];
  }>("rules", desk);
  const [form, setForm] = useState(empty),
    [preview, showPreview] = useState<Preview>(),
    [message, say] = useState("");
  const editable = mutable(desk);
  function update(field: keyof typeof empty, value: string) {
    setForm({ ...form, [field]: field === "minutes" ? Number(value) : value });
    showPreview(undefined);
    say("");
  }
  async function run(operation: string, rule?: Rule) {
    say("");
    if (rule) {
      const result = await post<{ changed?: number }>({
        operation,
        id: rule.id,
        version: rule.version,
      });
      if (result)
        say(
          operation === "apply"
            ? result.changed +
                " untouched incident" +
                (result.changed === 1 ? "" : "s") +
                " updated."
            : rule.name + " · " + (rule.enabled ? "paused" : "enabled"),
        );
    } else if (operation === "preview")
      showPreview(await post<Preview>({ ...form, operation }, false));
    else if (await post({ ...form, operation })) {
      setForm(empty);
      showPreview(undefined);
      say("Published for newly opened incidents.");
    }
  }
  return (
    <Page
      desk={desk}
      title="Routing rules"
      subtitle="Route new incidents to an operator and set the first-response deadline. The first matching active rule wins."
      error={error}
      loading={!data}
    >
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      <div className="rule-grid">
        {editable && (
          <form
            className="panel rule-editor"
            onSubmit={(e) => {
              e.preventDefault();
              run("preview");
            }}
          >
            <h3>
              <GitBranch />
              New rule
            </h3>
            <label>
              Rule name
              <input
                required
                maxLength={70}
                value={form.name}
                placeholder="East desk escalation"
                onChange={(e) => update("name", e.target.value)}
              />
            </label>
            <div className="form-pair">
              <label>
                When outcome is
                <select
                  value={form.outcome}
                  onChange={(e) => update("outcome", e.target.value)}
                >
                  {["any", "mismatch", "missing", "duplicate", "unknown"].map(
                    (v) => (
                      <option key={v} value={v}>
                        {title(v)}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Branch
                <select
                  value={form.branch}
                  onChange={(e) => update("branch", e.target.value)}
                >
                  <option value="">All branches</option>
                  {desk.box?.branches.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="form-pair">
              <label>
                Set priority
                <select
                  value={form.priority}
                  onChange={(e) => update("priority", e.target.value)}
                >
                  {priorities.map((v) => (
                    <option key={v} value={v}>
                      {title(v)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Respond in minutes
                <input
                  type="number"
                  min={1}
                  max={10080}
                  required
                  value={form.minutes || ""}
                  onChange={(e) => update("minutes", e.target.value)}
                />
              </label>
            </div>
            <div className="form-pair">
              <label>
                Assign to
                <select
                  value={form.owner}
                  onChange={(e) => update("owner", e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {data?.operators.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Tag
                <input
                  value={form.tag}
                  maxLength={32}
                  placeholder="Dispatch"
                  onChange={(e) => update("tag", e.target.value)}
                />
              </label>
            </div>
            {preview && (
              <div className="preview" role="status">
                <strong>
                  {preview.count} eligible existing incident
                  {preview.count === 1 ? "" : "s"}
                </strong>
                <p>{preview.examples.join(" · ")}</p>
                <small>
                  Preview only. Publishing affects future incidents.
                </small>
              </div>
            )}
            <div className="toolbar">
              <button disabled={busy} type="submit">
                <ScanSearch />
                Preview matches
              </button>
              <button
                type="button"
                className="primary"
                disabled={!preview || busy}
                onClick={() => run("publish")}
              >
                <Plus />
                Publish rule
              </button>
            </div>
          </form>
        )}
        <div>
          <h3 className="section-title">
            Rules in order <code>{data?.rules.length}</code>
          </h3>
          {data?.rules.map((rule, index) => (
            <article key={rule.id} className="panel rule">
              <div className="between">
                <h3>
                  <code>{String(index + 1).padStart(2, "0")}</code>
                  {rule.name}
                </h3>
                <small>{rule.enabled ? "Active" : "Paused"}</small>
              </div>
              <p>
                {title(rule.outcome)} · {rule.branch || "Any branch"}{" "}
                <ArrowRight />{" "}
                <span className={"priority " + rule.priority}>
                  {title(rule.priority)}
                </span>
              </p>
              <p>
                {rule.owner || "Unassigned"} · {rule.minutes} min{" "}
                {rule.tag && " · " + rule.tag}
              </p>
              {editable && (
                <div className="toolbar">
                  <button
                    disabled={busy}
                    onClick={() => run(rule.enabled ? "pause" : "enable", rule)}
                  >
                    {rule.enabled ? <Pause /> : <Play />}
                    {rule.enabled ? "Pause" : "Enable"}
                  </button>
                  {rule.enabled && (
                    <button disabled={busy} onClick={() => run("apply", rule)}>
                      Apply to eligible cases
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
          {!data?.rules.length && (
            <p className="panel hint">
              No routing rules yet. New incidents start with normal priority, no
              owner and a one-hour response target.
            </p>
          )}
          {editable && (
            <p className="hint">
              Applying an existing rule updates up to 100 untouched, unassigned
              incidents at a time. Manual decisions are preserved.
            </p>
          )}
        </div>
      </div>
    </Page>
  );
}
