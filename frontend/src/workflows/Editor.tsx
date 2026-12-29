import { useState } from "react";
import { Plus, Trash2, Save, GitFork } from "lucide-react";
import {
  catalog,
  triggers,
  branches,
  types,
  title,
  modelKinds,
  params,
  type Kind,
  type Step,
  type Graph,
  type Library,
  type Parameters,
} from "./model";
import Canvas from "./Canvas";
import { useInspector } from "./useInspector";

type Props = {
  graph: Graph;
  lib: Library;
  selected: string;
  pick: (s: string) => void;
  update: (g: Graph, selected?: string) => void;
  save: (copy: boolean) => void;
  busy: boolean;
  dirty: boolean;
};
const docs: Partial<Record<Kind, string>> = {
  manual: "Enter a request, sample parcel and priority in Run setup.",
  incident:
    "Pin a recorded incident revision. This workflow never edits the selected incident.",
  fielddesk:
    "Pin the original ticket or invoice. A change invalidates the review.",
  http: "Read the status of the two loopback services on ports 5679 and 8766. Three seconds per check or less.",
  mcp_orders:
    "Query the approved Fielddesk MCP server with a synthetic PKG reference. Timeout 12 seconds.",
  orders: "Read a synthetic parcel from the local order catalog.",
  webhook:
    "After saving, create a server key in Triggers. A client can queue work only.",
  schedule:
    "Due schedules queue a single request per tick. Missed slots are combined.",
  receipt:
    "Read the CRM independently. If the response is uncertain, repeat only the read.",
  n8n: "For the isolated lab only. Put a human approval before this step and Verify CRM after it. No user text is transmitted.",
  review:
    "The operator reviews a proposal tied to the source and target. Declining must lead to a held exit.",
  evaluate:
    "Compare the saved trace using the same checks as Trace explorer. Unknown checks stay visible.",
  agent:
    "This exact saved version and its approved tools will run after input inspection.",
  pipeline:
    "Create a linked pipeline. Review its steps there and collect its final result here.",
  retrieve:
    "Search your active reference documents locally. Passages stay in the step history.",
  parallel:
    "Read up to six parcel references with three workers. Join all outcomes in order.",
  batch:
    "Check up to six parcel references in order. Inspect each individual outcome.",
  wait: "Resume this run after the interval. No background model calls.",
  map: "Add text around a single upstream value. Only fields common to every path are available.",
};
export default function Editor({
  graph,
  lib,
  selected,
  pick,
  update,
  save,
  busy,
  dirty,
}: Props) {
  const { nodes } = graph;
  const stepPanel = useInspector<HTMLDivElement>(pick);
  const [adding, add] = useState<Kind>("map");
  const step = nodes.find((n) => n.key === selected) ?? nodes[0],
    kind = step.kind,
    c = step.config;
  const [label, Icon] = catalog[kind];
  const change = (id: string, patch: Partial<Step>) =>
    update({
      ...graph,
      nodes: nodes.map((n) => (n.key === id ? { ...n, ...patch } : n)),
    });
  const edit = (patch: Partial<Step>) => change(step.key, patch);
  function config(patch: Parameters) {
    edit({ config: { ...c, ...patch } });
  }
  function insert() {
    let i = 1;
    while (nodes.some((n) => n.key === adding + i)) i++;
    const key = adding + i;
    const other = nodes.find(
      (n) => n.kind === "finish" && n.config.outcome === "held",
    );
    const next: Step = {
      kind: adding,
      title: "",
      key,
      config: params(adding, lib),
      next: adding === "finish" ? "" : step.next,
      otherwise: branches.includes(adding) ? other?.key || "" : "",
    };
    const steps = [...nodes];
    if (adding !== "finish" && kind !== "finish")
      steps[steps.indexOf(step)] = { ...step, next: key };
    steps.splice(nodes.indexOf(step) + 1, 0, next);
    update({ ...graph, nodes: steps }, key);
  }
  function remove() {
    const remaining = nodes
      .filter((n) => n !== step)
      .map((n) => ({
        ...n,
        next: n.next === step.key ? step.next : n.next,
        otherwise: n.otherwise === step.key ? step.next : n.otherwise,
      }));
    update({ ...graph, nodes: remaining }, remaining[0].key);
  }
  const options = nodes.filter((n) => n !== step);
  const exit = (port: "next" | "otherwise", name: string) => (
    <label>
      {name}
      <select
        value={step[port]}
        onChange={(e) => edit({ [port]: e.target.value })}
      >
        <option value="">Connect a step…</option>
        {options
          .filter((n) => !triggers.includes(n.kind))
          .map((n) => (
            <option key={n.key} value={n.key}>
              {n.key} · {title(n)}
            </option>
          ))}
      </select>
    </label>
  );
  const select = (
    key: string,
    name: string,
    choices: [string | number, string][],
    number = false,
  ) => (
    <label>
      {name}
      <select
        value={String(c[key] ?? "")}
        onChange={(e) =>
          config({ [key]: number ? +e.target.value : e.target.value })
        }
      >
        <option value={number ? "0" : ""}>Select…</option>
        {choices.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  const input = (k: string, name: string, max = 180) => (
    <label>
      {name}
      <input
        maxLength={max}
        value={String(c[k] ?? "")}
        onChange={(e) => config({ [k]: e.target.value })}
      />
    </label>
  );
  return (
    <>
      <section className="wb-card wb-stack wf-editor">
        <div className="wb-row">
          <input
            aria-label="Workflow name"
            maxLength={80}
            value={graph.name}
            onChange={(e) => update({ ...graph, name: e.target.value })}
          />
          <small>
            {nodes.length} / 24 steps ·{" "}
            {dirty
              ? "Unsaved edits"
              : graph.version
                ? "Saved v" + graph.version
                : "Template"}
          </small>
          <div className="wb-row">
            {graph.id && (
              <button onClick={() => save(true)} disabled={busy}>
                <GitFork />
                Save copy
              </button>
            )}
            <button
              className="primary"
              onClick={() => save(false)}
              disabled={busy || (!dirty && !!graph.id)}
            >
              <Save />
              {graph.id ? "Save revision" : "Save workflow"}
            </button>
          </div>
        </div>
        <div className="wf-grid" ref={stepPanel.canvas}>
          <div>
            <Canvas
              nodes={nodes}
              selected={step.key}
              pick={stepPanel.inspect}
              connect={(id, port, to) => change(id, { [port]: to })}
            />
            <p>
              Choose a step to edit it. Drag between ports or use the exit
              menus. Saved revisions are immutable.
            </p>
          </div>
          <div
            className="wb-stack wf-settings"
            ref={stepPanel.pane}
            tabIndex={-1}
          >
            <button className="wf-back" onClick={stepPanel.back}>
              Back to canvas
            </button>
            <div className="wb-row">
              <h3>
                <Icon />
                {label}
              </h3>
              <code>{step.key}</code>
            </div>
            <label>
              Edit step
              <select value={step.key} onChange={(e) => pick(e.target.value)}>
                {nodes.map((n) => (
                  <option key={n.key} value={n.key}>
                    {n.key} · {title(n)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Display name
              <input
                value={step.title}
                maxLength={56}
                placeholder={label}
                onChange={(e) => edit({ title: e.target.value })}
              />
            </label>
            {triggers.includes(kind) && (
              <label>
                Start from
                <select
                  value={kind}
                  onChange={(e) => {
                    const k = e.target.value as Kind;
                    edit({ kind: k, config: params(k, lib) });
                  }}
                >
                  {triggers.map((k) => (
                    <option key={k} value={k}>
                      {catalog[k][0]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {docs[kind] && <p>{docs[kind]}</p>}
            {"path" in c &&
              select(
                "path",
                "Read field",
                options.flatMap((n) =>
                  (lib.outputs[n.kind] ?? []).map((v): [string, string] => [
                    n.key + "." + v,
                    n.key + "." + v,
                  ]),
                ),
              )}
            {kind === "map" && (
              <div className="wb-two">
                {input("prefix", "Before", 240)}
                {input("suffix", "After", 240)}
              </div>
            )}
            {kind === "condition" && (
              <>
                {select("operator", "Comparison", [
                  ["is", "Equals"],
                  ["is_not", "Does not equal"],
                  ["contains", "Contains"],
                  ["exists", "Has a value"],
                  ["greater", "Greater than"],
                ])}
                {c.operator !== "exists" && input("value", "Compare with", 160)}
              </>
            )}
            {kind === "database" &&
              select("table", "Approved lookup", [
                ["runs", "Recent project runs"],
                ["builds", "GitHub builds"],
                ["queue", "Fielddesk queue"],
              ])}
            {kind === "agent" &&
              select(
                "revision",
                "Agent revision",
                lib.agents.map((a) => [a.id, a.name + " · v" + a.version]),
                true,
              )}
            {kind === "pipeline" &&
              select(
                "pipeline",
                "Linked pipeline",
                lib.pipelines.map((p) => [p.id, p.name]),
                true,
              )}
            {kind === "gemini" && (
              <>
                {select("project", "Gemini task", [
                  ["support", "Support reply"],
                  ["invoice", "Invoice extraction"],
                ])}
                <label className="wb-check">
                  <input
                    type="checkbox"
                    checked={!!c.judge}
                    onChange={(e) => config({ judge: e.target.checked })}
                  />
                  Include a model judge
                </label>
              </>
            )}
            {kind === "evaluate" &&
              select(
                "from_step",
                "Model step",
                options
                  .filter((n) => modelKinds.includes(n.kind))
                  .map((n) => [n.key, n.key + " · " + title(n)]),
              )}
            {kind === "review" && input("note", "Approval instructions", 280)}
            {kind === "n8n" &&
              select("scenario", "CRM scenario", [
                ["success", "Save with owner"],
                ["unassigned", "Omit the owner"],
                ["dropped", "Skip the webhook"],
              ])}
            {kind === "finish" &&
              select("outcome", "Final state", [
                ["done", "Complete"],
                ["held", "Hold"],
              ])}
            {["wait", "schedule"].includes(kind) && (
              <label>
                {kind === "wait" ? "Wait in seconds" : "Interval in minutes"}
                <input
                  type="number"
                  min="1"
                  value={Number(c.seconds ?? c.minutes)}
                  onChange={(e) =>
                    config({
                      [kind === "wait" ? "seconds" : "minutes"]:
                        +e.target.value,
                    })
                  }
                />
              </label>
            )}
            {Array.isArray(c.references) && (
              <label>
                Parcel IDs, comma separated
                <input
                  value={c.references.join(",")}
                  onChange={(e) =>
                    config({
                      references: e.target.value
                        .split(",")
                        .map((v) => v.trim()),
                    })
                  }
                />
              </label>
            )}
            {kind !== "finish" &&
              exit(
                "next",
                branches.includes(kind)
                  ? kind === "review"
                    ? "Approved"
                    : "Yes"
                  : "Next step",
              )}
            {branches.includes(kind) &&
              exit("otherwise", kind === "review" ? "Declined" : "No")}
            {nodes.length < 24 && (
              <div className="wf-insert">
                <label>
                  Insert after
                  <select
                    value={adding}
                    onChange={(e) => add(e.target.value as Kind)}
                  >
                    {types
                      .filter((k) => !triggers.includes(k))
                      .map((k) => (
                        <option key={k} value={k}>
                          {catalog[k][0]}
                        </option>
                      ))}
                  </select>
                </label>
                <button onClick={insert}>
                  <Plus />
                  Add
                </button>
              </div>
            )}
            {!triggers.includes(kind) && (
              <button onClick={remove}>
                <Trash2 />
                Remove step
              </button>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
