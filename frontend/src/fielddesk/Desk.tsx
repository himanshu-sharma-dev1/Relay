import RecordSplit from "../workbench/RecordSplit";
import { useState } from "react";
import {
  Inbox,
  Plus,
  Mail,
  FileText,
  RefreshCw,
  Copy,
  Download,
  ScanSearch,
  Play,
  Send,
  ShieldCheck,
} from "lucide-react";
import { stamp } from "../api";
import {
  Frame,
  MissingRecord,
  kinds,
  saveFile,
  type Registry,
} from "../workbench/shared";
import { RequestState, useData, type PageProps } from "../operations/shared";
import { Checks, Output, Trace, HoldReason } from "../projects/Results";
import { useExecution, Progress } from "../projects/useExecution";
import type { Run, State } from "../projects/types";
import { Profiles, type Profile } from "../projects/Profiles";
import { openCase } from "../operations/shared";
import Sync from "./Sync";
import Intake, { type Draft, type Task } from "./Intake";
import "../evaluate/evaluation.css";
export const states = {
  queued: "Queued",
  ready: "Ready for review",
  blocked: "Blocked",
  verified: "Receipt verified",
  conflict: "Check source",
};
export type Item = {
  id: string;
  project: Task;
  summary: string;
  state: keyof typeof states;
  attempts: number;
};
type Request = Item & {
  enquiry?: number | null;
  text: string;
  runs: Run[];
  receipt: { run: number; output: Run["output"] } | null;
};
export default function Queue({ desk }: PageProps) {
  const { data, refreshing, post, busy, error } = useData<{
    items: Item[];
    monitor: boolean;
  }>("fielddesk", desk);
  const [message, say] = useState("");
  const [q, filter] = useState(""),
    [stage, choose] = useState(""),
    [id, select] = useState<string | undefined>(desk.entry),
    [draft, compose] = useState<Draft>();
  const items = (data?.items ?? []).filter(
    (i) =>
      (!stage || i.state === stage) &&
      [i.id, i.summary, i.project]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const missing = id && data && !data.items.some((item) => item.id === id);
  const current = items.find((i) => i.id === id) ?? items[0];
  function pick(key?: string) {
    select(key);
    desk.remember(key);
  }
  function reset() {
    filter("");
    choose("");
    pick();
  }
  async function submit(d: Draft) {
    const saved = await post<{ id: string }>({ op: "submit", ...d });
    if (saved) {
      compose(undefined);
      filter("");
      choose("");
      pick(saved.id);
    }
  }
  return (
    <Frame
      loading={!data}
      retry={() => desk.load()}
      title="Fielddesk"
      category="Operate / Local handoffs"
      description="Queue tickets and invoices, verify the output and read the reviewed draft back from the local client."
      busy={refreshing || busy}
      error={error}
      tools={
        <>
          {data?.monitor ? (
            <Sync desk={desk} />
          ) : (
            <button aria-label="Refresh Fielddesk" onClick={() => desk.load()}>
              <RefreshCw />
            </button>
          )}
          <button
            className="primary"
            disabled={!!draft}
            onClick={() => compose({ project: "support", text: "" })}
          >
            <Plus />
            New request
          </button>
        </>
      }
    >
      <RecordSplit label="requests" active={desk.entry}>
        <aside className="wb-stack">
          <div className="wb-card wb-list">
            <input
              type="search"
              aria-label="Search requests"
              placeholder="Find a request"
              value={q}
              onChange={(e) => filter(e.target.value)}
            />
            <select
              aria-label="Request status"
              value={stage}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">All requests · {data?.items.length ?? 0}</option>
              {Object.entries(states).map(([k, v]) => (
                <option value={k} key={k}>
                  {v} · {data?.items.filter((i) => i.state === k).length ?? 0}
                </option>
              ))}
            </select>
            {items.map((item) => (
              <button
                key={item.id}
                disabled={!!draft}
                aria-pressed={current?.id === item.id && !draft}
                onClick={() => pick(item.id)}
              >
                {item.project === "support" ? <Mail /> : <FileText />}
                <span>
                  <b>{item.summary.slice(0, 54)}</b>
                  <small>
                    {item.id} · {states[item.state]}
                  </small>
                </span>
              </button>
            ))}
            {!items.length && !!data?.items.length && (
              <p>No requests match these filters.</p>
            )}
            {data &&
              !["sample-1", "sample-2", "sample-3", "sample-4"].every((k) =>
                data.items.some((i) => i.id === k),
              ) && (
                <button
                  disabled={busy || !!draft}
                  onClick={async () => {
                    const r = await post<{ added: number }>({ op: "examples" });
                    if (r) {
                      say(r.added + " examples added. Existing files kept.");
                      filter("");
                      choose("");
                      pick("sample-4");
                    }
                  }}
                >
                  Load four examples
                </button>
              )}
            {message && <p role="status">{message}</p>}
          </div>
        </aside>
        {draft ? (
          <Intake
            draft={draft}
            submit={submit}
            cancel={() => compose(undefined)}
            busy={busy}
          />
        ) : missing ? (
          <MissingRecord
            kind="Request"
            action="Show available requests"
            reset={reset}
          />
        ) : current ? (
          <Case desk={desk} id={current.id} key={current.id} copy={compose} />
        ) : data?.items.length ? (
          <div className="wb-card wb-empty">
            <h3>No requests match</h3>
            <button onClick={reset}>Clear filters</button>
          </div>
        ) : (
          <div className="wb-card wb-empty">
            <Inbox />
            <h3>Start with a ticket or invoice</h3>
            <p>
              Open a new request to enter a real example or load sample text.
              Fielddesk also reads requests from the independent command-line
              client.
            </p>
            <button onClick={() => compose({ project: "invoice", text: "" })}>
              Add an invoice
            </button>
          </div>
        )}
      </RecordSplit>
    </Frame>
  );
}
function Case({
  desk,
  id,
  copy,
}: PageProps & { id: string; copy: (d: Draft) => void }) {
  const { data: d, error } = useData<Request>(
    "fielddesk?key=" + encodeURIComponent(id),
    desk,
  );
  const actions = useData<State>("projects", desk);
  const registry = useData<Registry>("registry", desk);
  const stream = useExecution(desk);
  const [profile, configure] = useState<Profile>({});
  const [version, set] = useState(0),
    [picked, pick] = useState<number>(),
    [judge, toggle] = useState(false);
  const [context, inspect] = useState<{ data: object; signature: string }>();
  if (!d || !actions.data || !registry.data)
    return (
      <RequestState
        title="request"
        error={error || actions.error || registry.error}
        retry={() => desk.load()}
      />
    );
  const run = d.runs.find((r) => r.id === picked) ?? d.runs[0];
  const agents =
    registry.data?.agents.flatMap((a) =>
      a.versions.filter((v) => v.project === d.project && v.id === a.published),
    ) ?? [];
  const custom = agents.find((v) => v.id === version);
  const body = {
    ...profile,
    project: d.project,
    key: id,
    revision: custom?.id,
    judge,
  };
  const busy = actions.busy || stream.busy;
  const locked = d.state === "conflict" || d.state === "verified";
  return (
    <div className="wb-stack">
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <code>
            {kinds[d.project]} · {d.id}
          </code>
          <b className={d.state === "verified" ? "pj-ok" : "pj-hold"}>
            {states[d.state]}
          </b>
        </div>
        <pre>{d.text}</pre>
        <div className="wb-row">
          <small>
            {d.attempts} matching {d.attempts === 1 ? "run" : "runs"}
          </small>
          <button
            disabled={busy}
            onClick={() =>
              desk.jump("datasets", "capture-" + d.project + "-" + d.id)
            }
          >
            Make test case
          </button>
          {d.enquiry && (
            <button
              disabled={busy}
              onClick={() => openCase(desk, "FD-" + id, d.enquiry!)}
            >
              <Inbox />
              View handoff
            </button>
          )}
          {run && (
            <button
              disabled={busy}
              onClick={() => desk.jump("traces", run.id, run.project)}
            >
              Trace #{run.id}
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => copy({ text: d.text, project: d.project })}
          >
            <Copy />
            Copy as new request
          </button>
        </div>
        {d.state === "blocked" && d.runs[0] && <HoldReason run={d.runs[0]} />}
        {d.receipt && (
          <div className="wb-indent">
            <div className="wb-row">
              <b>
                <ShieldCheck /> Verified draft · #{d.receipt.run}
              </b>
              <button onClick={() => saveFile("fielddesk-" + id, d.receipt)}>
                <Download />
                Receipt
              </button>
            </div>
            <pre>{JSON.stringify(d.receipt.output, null, 2)}</pre>
            <p>
              Fielddesk’s saved response matches the source, checked run and
              exact output. No customer message or payment was sent.
            </p>
          </div>
        )}
        {d.state === "conflict" && (
          <p role="alert">
            The saved receipt cannot be verified against the current source. No
            overwrite is permitted. Compare the original files or create a new
            request.
          </p>
        )}
        {!locked && (
          <>
            <label>
              Run with
              <select
                value={custom?.id ?? 0}
                disabled={busy}
                onChange={(e) => {
                  set(Number(e.target.value));
                  inspect(undefined);
                }}
              >
                <option value="0">Built-in · {kinds[d.project]}</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · v{a.version}
                  </option>
                ))}
              </select>
            </label>
            <p>{custom?.prompt || actions.data?.prompts[d.project]}</p>
            {!custom && (
              <label className="wb-check">
                <input
                  type="checkbox"
                  checked={judge}
                  disabled={busy}
                  onChange={(e) => toggle(e.target.checked)}
                />
                Include a separate Gemini judge
              </label>
            )}
            {!custom && (
              <Profiles
                models={actions.data?.models}
                judge={judge}
                current={profile}
                change={(v) => configure({ ...profile, ...v })}
              />
            )}
            <button
              disabled={busy}
              onClick={async () =>
                inspect(await actions.post({ op: "inspect", ...body }, false))
              }
            >
              <ScanSearch />
              Inspect request
            </button>
            {context && (
              <>
                <pre>{JSON.stringify(context.data, null, 2)}</pre>
                <div className="wb-row">
                  <p>
                    Send this input to Gemini ·{" "}
                    {(custom?.judge ?? judge) ? "2 calls" : "1 call"}
                  </p>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={async () => {
                      const r = await stream.invoke({
                        ...body,
                        signature: context.signature,
                      });
                      if (r) {
                        inspect(undefined);
                        pick(r.id);
                      }
                    }}
                  >
                    <Play />
                    Process with Gemini
                  </button>
                </div>
              </>
            )}
            <Progress stream={stream} />
          </>
        )}
      </section>
      {(error || actions.error || registry.error) && (
        <p role="alert">{error || actions.error || registry.error}</p>
      )}
      {run && (
        <>
          {d.runs.length > 1 && (
            <select
              aria-label="Select saved attempt"
              value={run.id}
              onChange={(e) => pick(Number(e.target.value))}
            >
              {d.runs.map((r) => (
                <option value={r.id} key={r.id}>
                  Run #{r.id} · {stamp(r.created)} ·{" "}
                  {r.passed ? "Checks passed" : "Held"}
                </option>
              ))}
            </select>
          )}
          <Output desk={desk} run={run} />
          <Checks run={run} />
          {!locked && (
            <div className="wb-row wb-card">
              <p>
                {run.passed
                  ? "Review the answer and verify it in local Fielddesk."
                  : "This attempt must pass its checks before you can return it."}
              </p>
              <button
                className="primary"
                disabled={busy || !run.passed}
                onClick={async () => {
                  if (confirm("Return this exact reviewed draft to Fielddesk?"))
                    await actions.post({
                      op: "return",
                      id: run.id,
                      confirmed: true,
                    });
                }}
              >
                <Send />
                Return and verify
              </button>
            </div>
          )}
          <Trace run={run} />
        </>
      )}
    </div>
  );
}
