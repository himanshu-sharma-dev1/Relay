import ResultPane from "./ResultPane";
import { useState } from "react";
import { Play, ScanSearch } from "lucide-react";
import { useData, type PageProps } from "../operations/shared";
import type { Run, State } from "../projects/types";
import { Output, Trace, Checks } from "../projects/Results";
import { useExecution, Progress } from "../projects/useExecution";
import { Inputs, Planner } from "./Playground";
import type { Revision } from "./shared";

export default function TryAgent({
  desk,
  agent,
}: PageProps & { agent: Revision }) {
  const {
    data,
    post,
    busy: submitting,
    error,
  } = useData<State>("projects", desk);
  const stream = useExecution(desk);
  const busy = submitting || stream.busy;
  const [remember, keep] = useState(false),
    [plan, choose] = useState<string>(),
    [partial, accept] = useState(false);
  const [text, write] = useState(""),
    [key, select] = useState(""),
    [previous, usePrevious] = useState<number>();
  const [preview, inspect] = useState<{ data: object; signature: string }>(),
    [run, result] = useState<Run>();
  const choices = data?.items.filter((x) => x.project === agent.project) ?? [];
  const saved = data?.history.filter((r) => r.agent?.id === agent.id) ?? [];
  const input = {
    project: agent.project,
    revision: agent.id,
    key,
    text: key ? "" : text,
    previous,
    remember,
    plan,
    partial,
  };
  async function invoke() {
    const answer = await stream.invoke({
      ...input,

      signature: preview?.signature,
    });
    if (answer) {
      result(answer);
      inspect(undefined);
    }
  }
  function reset() {
    choose(undefined);
    accept(false);
    inspect(undefined);
    result(undefined);
  }
  return (
    <div className={preview || run ? "wb-output-split" : "wb-stack"}>
      <div className="wb-stack">
        <section className="wb-card wb-stack">
          <div className="wb-row">
            <h3>
              {agent.name} · v{agent.version}
            </h3>
            <small>{agent.model || data?.model}</small>
          </div>
          {agent.template ? (
            <div className="wb-two">
              <article className="wb-indent">
                <b>Source template</b>
                <p>{agent.template.source}</p>
                <pre>{JSON.stringify(agent.template.values, null, 2)}</pre>
              </article>
              <article className="wb-indent">
                <b>Rendered instructions</b>
                <p>{agent.prompt}</p>
              </article>
            </div>
          ) : (
            <p>{agent.prompt}</p>
          )}
          <small>
            {agent.fields.length
              ? "Required fields · " + agent.fields.join(", ") + " · "
              : ""}
            {agent.judge ? "Judge · " + agent.judge_model : "No model judge"}
          </small>
          <Inputs
            desk={desk}
            agent={agent}
            busy={busy}
            pick={(row) => {
              write(row.text);
              select(row.key);
              usePrevious(undefined);
              reset();
            }}
          />
          {agent.project !== "assistant" && (
            <label>
              Source
              <select
                disabled={busy}
                value={key}
                onChange={(e) => {
                  select(e.target.value);
                  reset();
                }}
              >
                <option value="">
                  {agent.project === "devops"
                    ? "Choose an inspected build"
                    : "Type a request"}
                </option>
                {choices.map((x) => (
                  <option value={x.id} key={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {agent.project === "devops" && !choices.length && (
            <button onClick={() => desk.go("builds")}>
              Read jobs in Build monitor
            </button>
          )}
          {agent.project === "assistant" && !!saved.length && (
            <label>
              Include a previous answer
              <select
                disabled={busy}
                value={previous ?? ""}
                onChange={(e) => {
                  usePrevious(Number(e.target.value) || undefined);
                  reset();
                }}
              >
                <option value="">No memory</option>
                {saved.map((r) => (
                  <option key={r.id} value={r.id}>
                    #{r.id} ·{" "}
                    {String(r.output.answer || "No answer").slice(0, 80)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!key && agent.project !== "devops" && (
            <label>
              Input
              <textarea
                disabled={busy}
                rows={4}
                maxLength={6000}
                placeholder="Ask a question or paste the text to process"
                value={text}
                onChange={(e) => {
                  write(e.target.value);
                  reset();
                }}
              />
            </label>
          )}
          <label className="wb-check">
            <input
              type="checkbox"
              disabled={busy}
              checked={remember}
              onChange={(e) => {
                keep(e.target.checked);
                inspect(undefined);
              }}
            />
            Save the inspected input privately for replay and evaluation
          </label>
          {data?.ready &&
            agent.tools.length > 0 &&
            (!!key || !!text.trim()) && (
              <Planner
                examples={desk.box?.examples}
                key={key + "|" + text}
                agent={agent}
                busy={busy}
                input={input}
                onPlan={(value, partial) => {
                  choose(value);
                  accept(!!partial);
                  inspect(undefined);
                  result(undefined);
                }}
              />
            )}
          {plan && (
            <small>
              {partial
                ? "Partial evidence accepted"
                : "Using agent-selected reads"}{" "}
              · inspect the final context before generation.
            </small>
          )}
          <button
            disabled={
              busy || (!key && (!text.trim() || agent.project === "devops"))
            }
            onClick={async () => {
              result(undefined);
              inspect(await post({ ...input, op: "inspect" }, false));
            }}
          >
            <ScanSearch />
            Inspect context
          </button>
          <Progress stream={stream} />
          {error && <p role="alert">{error}</p>}
        </section>
        {!!saved.length && (
          <section className="wb-card wb-stack">
            <h3>Saved runs for this version</h3>
            {saved.map((r) => (
              <button
                key={r.id}
                aria-pressed={run?.id === r.id}
                onClick={() => {
                  result(r);
                  inspect(undefined);
                }}
              >
                #{r.id} · {r.source} · {r.passed ? "Passed" : "Check required"}{" "}
                · {r.ms.toFixed(0)} ms
              </button>
            ))}
          </section>
        )}
      </div>
      {(preview || run) && (
        <ResultPane identity={run?.id ?? preview?.signature ?? ""}>
          {preview && (
            <section className="wb-card wb-stack">
              <h3>Inspected input</h3>
              <small>
                {JSON.stringify(preview.data).length} context characters ·
                evidence {preview.signature.slice(0, 12)}
              </small>
              <pre>{JSON.stringify(preview.data, null, 2)}</pre>
              <p>
                {desk.box?.examples
                  ? "This uses the scripted practice responder."
                  : "Send this context and the saved instructions to Google."}{" "}
                {agent.judge
                  ? "Includes a second call for the judge."
                  : "One generation."}
              </p>
              {data?.ready ? (
                <button className="primary" disabled={busy} onClick={invoke}>
                  <Play />
                  {busy ? "Running…" : "Run agent"}
                </button>
              ) : (
                <button onClick={() => desk.go("assistant")}>
                  Set up Gemini
                </button>
              )}
            </section>
          )}
          {run && (
            <>
              <Output desk={desk} run={run} />
              <Checks run={run} />
              <Trace run={run} />
              <button onClick={() => desk.jump("traces", run.id)}>
                Open trace #{run.id}
              </button>
            </>
          )}
        </ResultPane>
      )}
    </div>
  );
}
