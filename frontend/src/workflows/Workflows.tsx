import { useState } from "react";
import { ArrowUpRight, GitBranch, RefreshCw, Play } from "lucide-react";
import { stamp } from "../api";
import { useData, type PageProps } from "../operations/shared";
import { Frame, Tabs } from "../workbench/shared";
import {
  templates,
  template,
  type Library,
  type Graph,
  type Definition,
  type Draft,
} from "./model";
import Editor from "./Editor";
import Launch from "./Launch";
import RunPanel from "./RunPanel";
import "./workflows.css";
const tabs = ["Design", "Run setup", "Runs", "Triggers"] as const;
type Tab = (typeof tabs)[number];
export default function Workflows(props: PageProps) {
  const { desk } = props;
  const model = useData<Library>("workflows", desk);
  const { data, error, busy, refreshing } = model;
  return (
    <Frame
      title="AI workflows"
      category="Build / Flow builder"
      description="Connect tools and agents. Inspect each decision and check the receiving system."
      loading={!data}
      error={error}
      busy={busy || refreshing}
      retry={() => desk.load()}
      tools={
        <>
          <button onClick={() => desk.load()}>
            <RefreshCw />
            Refresh
          </button>
          <button onClick={() => desk.go("flows")}>
            <GitBranch />
            Incident flows
          </button>
        </>
      }
    >
      {data && (
        <Workspace {...props} lib={data} busy={busy} post={model.post} />
      )}
    </Frame>
  );
}

function Workspace({
  desk,
  lib,
  busy,
  post,
}: PageProps & {
  lib: Library;
  busy: boolean;
  post: ReturnType<typeof useData<Library>>["post"];
}) {
  const current = Number(desk.entry?.match(/^work-(\d+)$/)?.[1]) || undefined;
  const [id, select] = useState(current);
  const [tab, change] = useState<Tab>(() =>
    current || desk.entry === "work-runs"
      ? "Runs"
      : desk.entry === "work-triggers"
        ? "Triggers"
        : "Design",
  );
  const [draft, setDraft] = useState<Draft>(
    () =>
      desk.automation.current ?? {
        graph: lib.definitions[0] ?? template(templates[0], lib),
        dirty: false,
        selected: "source",
      },
  );
  const [q, find] = useState("");
  const [filter, status] = useState("");
  const { graph: g, dirty, selected } = draft;
  function update(value: Draft) {
    setDraft(value);
    desk.automation.current = value;
  }
  function nav(t: Tab, run?: number) {
    change(t);
    select(run);
    desk.remember(
      run
        ? "work-" + run
        : t === "Runs"
          ? "work-runs"
          : t === "Triggers"
            ? "work-triggers"
            : "work",
    );
  }
  function open(run: number) {
    nav("Runs", run);
  }
  function replace(graph: Graph) {
    if (dirty && !confirm("Replace the unsaved workflow in this tab?")) return;
    update({ graph, dirty: false, selected: graph.nodes[0].key });
    nav(tab === "Triggers" && graph.id ? "Triggers" : "Design");
  }
  async function save(copy: boolean) {
    const value = await post<Definition>({
      op: "save",
      name: g.name,
      nodes: g.nodes,
      workflow: copy ? undefined : g.workflow,
      head: g.version,
    });
    if (value) {
      update({ graph: value, selected: value.nodes[0].key, dirty: false });
      nav("Run setup");
    }
  }
  const visible = lib.history.filter(
    (v) =>
      (!filter || filter === v.state) &&
      [v.name, v.key, v.correlation, String(v.id)].some((s) =>
        s.toLowerCase().includes(q.toLowerCase()),
      ),
  );
  return (
    <div className="wb-stack wf-work">
      <div className="wb-row">
        <fieldset disabled={busy} className="wf-tabs">
          <Tabs tabs={tabs} value={tab} onChange={(t) => nav(t)} />
        </fieldset>
        {lib.reviews > 0 && (
          <button
            onClick={() => {
              status("review");
              find("");
              nav("Runs");
            }}
          >
            {lib.reviews} awaiting approval
          </button>
        )}
        {g.id && !dirty && tab === "Design" && (
          <button onClick={() => nav("Run setup")}>
            <Play />
            Use v{g.version}
          </button>
        )}
      </div>
      {tab !== "Runs" && (
        <div className="wb-row start wf-select">
          <label>
            Template
            <select
              aria-label="Workflow template"
              value=""
              disabled={busy}
              onChange={(e) =>
                replace(
                  template(e.target.value as (typeof templates)[number], lib),
                )
              }
            >
              <option value="">Choose template…</option>
              {templates.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          {lib.definitions.length > 0 && (
            <label>
              Saved version
              <select
                disabled={busy}
                value={g.id || ""}
                onChange={(e) => {
                  const v = lib.definitions.find(
                    (d) => d.id === +e.target.value,
                  );
                  if (v) replace(v);
                }}
              >
                <option value="">Choose version…</option>
                {lib.definitions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} · v{d.version} · #{d.id}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      {tab === "Design" && (
        <Editor
          lib={lib}
          graph={g}
          busy={busy}
          dirty={dirty}
          save={save}
          selected={selected}
          pick={(selected) => update({ ...draft, selected })}
          update={(graph, s) =>
            update({ graph, selected: s || selected, dirty: true })
          }
        />
      )}
      {(tab === "Run setup" || tab === "Triggers") &&
        (g.id && !dirty ? (
          <Launch
            desk={desk}
            key={g.id + tab}
            graph={g as Definition}
            lib={lib}
            triggers={tab === "Triggers"}
            open={open}
            post={post}
            busy={busy}
          />
        ) : (
          <section className="wb-card wb-stack">
            <h3>Save a version first</h3>
            <p>
              Open a saved version or check the current design before starting
              it. The saved version fixes the steps and rules used by every
              execution.
            </p>
            <button onClick={() => nav("Design")}>Review design</button>
          </section>
        ))}
      {tab === "Runs" &&
        (id ? (
          <RunPanel
            key={id}
            id={id}
            desk={desk}
            edit={replace}
            back={() => nav("Runs")}
          />
        ) : (
          <section className="wb-card wb-stack">
            <div className="wb-row">
              <h3>Recent executions</h3>
              <input
                type="search"
                aria-label="Find a workflow run"
                placeholder="Request ID or workflow"
                value={q}
                onChange={(e) => find(e.target.value)}
              />
              <select
                aria-label="Filter workflow state"
                value={filter}
                onChange={(e) => status(e.target.value)}
              >
                <option value="">All states</option>
                {Array.from(new Set(lib.history.map((r) => r.state))).map(
                  (s) => (
                    <option key={s}>{s}</option>
                  ),
                )}
              </select>
            </div>
            <div className="wb-list">
              {visible.map((r) => (
                <button key={r.id} onClick={() => open(r.id)}>
                  <span>
                    #{r.id} · {r.name} · v{r.revision}
                    <small>
                      {r.key} · {stamp(r.updated)}
                    </small>
                  </span>
                  <span>
                    {r.state} · {r.cursor} <ArrowUpRight />
                  </span>
                </button>
              ))}
            </div>
            {!visible.length &&
              (lib.history.length ? (
                <button
                  onClick={() => {
                    find("");
                    status("");
                  }}
                >
                  Clear filters
                </button>
              ) : (
                <>
                  <p>
                    No recorded executions yet. Try Parcel triage with a
                    synthetic order. No model call is needed.
                  </p>
                  <button
                    onClick={() => replace(template("Parcel triage", lib))}
                  >
                    Open parcel triage
                  </button>
                </>
              ))}
          </section>
        ))}
    </div>
  );
}
