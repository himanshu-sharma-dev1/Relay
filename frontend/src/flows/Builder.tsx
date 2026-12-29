import {
  ArrowDownToLine,
  CheckCheck,
  CirclePlay,
  GitBranch,
  History,
  LayoutTemplate,
  LoaderCircle,
  Plus,
  Redo2,
  Save,
  Settings2,
  SquareStack,
  Undo2,
  Upload,
  WandSparkles,
  Workflow,
  X,
} from "lucide-react";
import { lazy } from "react";
import { type PageProps } from "../operations/shared";
import { templates, catalog } from "./model";
import { download } from "./exchange";
import useEditor, { type Editor } from "./useEditor";
import Canvas from "./Canvas";
import { Test, Edit, SavedList, RunList, Palette } from "./Panels";
import "./builder.css";

function Review({ ed }: { ed: Editor }) {
  return (
    <dialog ref={ed.confirm} className="review-flow">
      <div className="between">
        <h2>Confirm incident changes</h2>
        <button
          aria-label="Close change review"
          className="plain"
          onClick={() => ed.confirm.current?.close()}
        >
          <X />
        </button>
      </div>
      <p>
        {ed.draft.name} · {ed.current?.key} · evidence revision{" "}
        {ed.trace?.revision}
      </p>
      <ol>
        {ed.trace?.steps
          .filter(
            (s) =>
              ![
                "start",
                "finish",
                "condition",
                "evidence",
                "guidance",
              ].includes(s.kind),
          )
          .map((s) => (
            <li key={s.id}>{s.detail}</li>
          ))}
      </ol>
      <p>
        Only the local incident changes. No messages or CRM writes. The preview
        expires after five minutes or when the case changes.
      </p>
      <div className="inline">
        <button onClick={() => ed.confirm.current?.close()}>Cancel</button>
        <button className="primary" disabled={!!ed.busy} onClick={ed.apply}>
          <CheckCheck />
          Apply changes
        </button>
      </div>
    </dialog>
  );
}

const Workflows = lazy(() => import("../workflows/Workflows"));
export default function Builder({ desk }: PageProps) {
  return desk.box?.personal && desk.entry?.startsWith("work") ? (
    <Workflows desk={desk} />
  ) : (
    <IncidentBuilder desk={desk} />
  );
}
function IncidentBuilder({ desk }: PageProps) {
  const ed = useEditor(desk);
  const { graph, external, tab, step, trace, draft, write, busy } = ed;
  return (
    <div className={"workspace-page builder" + (ed.full ? " canvas-mode" : "")}>
      <div className="builder-shell">
        <header className="builder-header between">
          <div className="flow-title">
            <span className="flow-icon">
              <Workflow />
            </span>
            <div>
              {!external ? (
                <input
                  aria-label="Flow name"
                  value={draft.name}
                  maxLength={70}
                  disabled={!!busy}
                  onChange={(e) => ed.change({ name: e.target.value })}
                />
              ) : (
                <h2>{external.source} preview</h2>
              )}
              <small>
                {external
                  ? "Structure only · kept in browser"
                  : (draft.version ? "v" + draft.version + " · " : "") +
                    (draft.dirty
                      ? "Unsaved changes"
                      : draft.id
                        ? "Saved"
                        : "Draft") +
                    " · " +
                    desk.box!.workspace}
              </small>
            </div>
          </div>
          <div className="builder-tools">
            {desk.box?.personal && (
              <button onClick={() => desk.jump("flows", "work")}>
                <Workflow />
                AI workflows
              </button>
            )}
            <input
              hidden
              ref={ed.file}
              type="file"
              accept=".json,application/json"
              aria-label="Workflow JSON"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.currentTarget.value = "";
                if (file) ed.imported(file);
              }}
            />
            <button
              title="Open a Relay, n8n or Langflow JSON file"
              disabled={!!busy}
              onClick={() => ed.file.current?.click()}
            >
              <Upload />
              Import
            </button>
            {!external ? (
              <>
                <button
                  aria-label="Export flow"
                  title="Export Relay flow"
                  disabled={!!busy}
                  onClick={() => download(draft)}
                >
                  <ArrowDownToLine />
                </button>
                {draft.id && write && (
                  <button
                    title="Save a separate copy"
                    disabled={!!busy}
                    onClick={() => ed.save(true)}
                  >
                    Save copy
                  </button>
                )}
                {write && (
                  <button
                    disabled={!!busy}
                    onClick={() => ed.save()}
                    className="primary"
                  >
                    {busy === "save" ? (
                      <LoaderCircle className="spin" />
                    ) : (
                      <Save />
                    )}
                    Save flow
                  </button>
                )}
              </>
            ) : (
              <button className="primary" onClick={ed.returnToFlow}>
                Close preview
              </button>
            )}
          </div>
        </header>
        {(ed.notice || ed.error) && (
          <div className="flow-notice" role={ed.error ? "alert" : "status"}>
            {ed.error || ed.notice}
          </div>
        )}
        <div className="flow-deck">
          <section className="builder-stage">
            <div className="builder-toolbar">
              {!external ? (
                <>
                  <label className="preset">
                    <LayoutTemplate />
                    <select
                      aria-label="Flow template"
                      value=""
                      disabled={!!busy}
                      onChange={(e) => {
                        if (e.target.value !== "")
                          ed.loadDraft(templates[Number(e.target.value)]);
                      }}
                    >
                      <option value="">Templates</option>
                      {templates.map((d, i) => (
                        <option key={d.name} value={i}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="inline">
                    <button
                      className="plain"
                      aria-label="Undo"
                      title="Undo"
                      disabled={!ed.canUndo || !!busy}
                      onClick={() => ed.undo()}
                    >
                      <Undo2 />
                    </button>
                    <button
                      className="plain"
                      aria-label="Redo"
                      title="Redo"
                      disabled={!ed.canRedo || !!busy}
                      onClick={() => ed.undo(true)}
                    >
                      <Redo2 />
                    </button>
                    <button
                      className="plain"
                      aria-label="Arrange nodes"
                      title="Auto-arrange nodes"
                      disabled={!!busy}
                      onClick={ed.layout}
                    >
                      <WandSparkles />
                    </button>
                  </div>
                  <button
                    disabled={!!busy}
                    className="open-shelf"
                    aria-pressed={ed.adding}
                    onClick={() => ed.palette(!ed.adding)}
                  >
                    <Plus />
                    Add step
                  </button>
                </>
              ) : (
                <span>Read-only preview · {external.source}</span>
              )}
            </div>
            <Canvas
              graph={graph}
              external={external}
              selected={ed.selected}
              choose={ed.choose}
              report={ed.report}
              trace={trace}
              step={step}
              connect={ed.connect}
              move={(id, x, y) => ed.mutate(id, { x, y })}
              version={ed.canvasVersion}
              disabled={!!busy}
              full={ed.full}
              expand={() => ed.expand(!ed.full)}
            />
            {ed.adding && <Palette ed={ed} />}
            <footer className="flow-foot">
              <GitBranch />
              {external
                ? "Select a component to inspect its connections."
                : ed.report
                  ? "Rehearsal · " +
                    ed.report.cases.length +
                    " enquiries · visits per step. No changes applied."
                  : trace
                    ? step === undefined
                      ? "Highlighted path · " + trace.steps.length + " steps"
                      : catalog[trace.steps[step].kind][0] +
                        " · " +
                        trace.steps[step].detail
                    : "Select a node to edit it. Drag from an output to connect steps."}
            </footer>
          </section>
          <aside className="flow-panel">
            <nav className="flow-tabs">
              {(
                [
                  ["test", "Test", CirclePlay],
                  ["edit", "Node", Settings2],
                  ["library", "Saved", SquareStack],
                  ["history", "Runs", History],
                ] as const
              ).map(([key, name, Icon]) => (
                <button
                  key={key}
                  disabled={
                    !!busy || (!!external && !["test", "edit"].includes(key))
                  }
                  aria-pressed={tab === key}
                  onClick={() => {
                    ed.switchTo(key);
                    ed.palette(false);
                  }}
                >
                  <Icon />
                  {name}
                </button>
              ))}
            </nav>
            <fieldset className="flow-scroller" disabled={!!busy}>
              {tab === "test" ? (
                <Test ed={ed} />
              ) : tab === "edit" ? (
                <Edit ed={ed} />
              ) : tab === "library" ? (
                <SavedList ed={ed} />
              ) : (
                <RunList ed={ed} />
              )}
            </fieldset>
          </aside>
        </div>
      </div>
      <Review ed={ed} />
    </div>
  );
}
