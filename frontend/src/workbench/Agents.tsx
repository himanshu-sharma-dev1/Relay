import RecordSplit from "./RecordSplit";
import { useState } from "react";
import {
  Bot,
  MessagesSquare,
  Plus,
  Save,
  ArrowUpRight,
  Copy,
  GitBranch,
  BookOpen,
  ShieldCheck,
  Download,
  Play,
  SquareDashed,
  BrainCircuit,
  PencilLine,
} from "lucide-react";
import { useData, type PageProps } from "../operations/shared";
import { stamp } from "../api";
import {
  Frame,
  MissingRecord,
  Tabs,
  kinds,
  saveFile,
  type Definition,
  type Revision,
  type Registry,
  type Kind,
  type Knowledge,
} from "./shared";
import ToolBench from "./ToolBench";
import TryAgent from "./TryAgent";
import Instructions from "./Instructions";
import Compare from "./Compare";
import { Profiles } from "../projects/Profiles";

const blank: Definition = {
  name: "",
  project: "assistant",
  prompt: "",
  judge: false,
  fields: [],
  tools: [],
  documents: [],
  note: "",
};
const templates: [string, Kind, string][] = [
  [
    "Runbook assistant",
    "assistant",
    "Answer with concise steps drawn from the supplied passages. Include one source reference. State when evidence is missing.",
  ],
  [
    "Release analyst",
    "devops",
    "Explain the observed failure location to a release engineer. Recommend one check and avoid inferring the cause.",
  ],
  [
    "Customer care",
    "support",
    "Use the supplied policy. Write a concise and empathetic two-sentence response with one next question. Do not make promises.",
  ],
  [
    "Invoice reader",
    "invoice",
    "Extract amounts exactly as printed even if totals disagree. Leave missing values null.",
  ],
];
function flag<T>(items: T[], key: T) {
  return items.includes(key) ? items.filter((k) => k !== key) : [...items, key];
}
function initial(data?: Registry): Definition {
  return { ...blank, prompt: data?.prompts.assistant ?? "" };
}
export default function Agents({ desk }: PageProps) {
  const { data, refreshing, post, error, busy } = useData<Registry>(
    "registry",
    desk,
  );
  const refs = useData<Knowledge>("knowledge", desk);
  const created = desk.entry?.match(
    /^create-(assistant|support|invoice|devops)-(\d+)$/,
  );
  const recipe = templates.find((t) => t[1] === created?.[1]);
  const [draft, set] = useState<Definition | undefined>(() =>
      recipe
        ? { ...blank, name: recipe[0], project: recipe[1], prompt: recipe[2] }
        : undefined,
    ),
    [dirty, changed] = useState(false);
  const [selected, select] = useState<Revision>(),
    [isNew, fresh] = useState(!!recipe || desk.entry === "new");
  const [tab, show] = useState<
    "Compose" | "Try agent" | "Versions" | "Compare" | "Tools"
  >(desk.entry === "tools" ? "Tools" : "Compose");
  const [q, filter] = useState(""),
    [notice, say] = useState("");
  const [field, write] = useState("");
  const pinned = Number(desk.entry?.match(/^revision-(\d+)$/)?.[1]);
  const requested = pinned
    ? data?.agents.flatMap((a) => a.versions).find((v) => v.id === pinned)
    : undefined;
  const rev =
    selected ??
    (isNew ? undefined : (requested ?? data?.agents[0]?.versions[0]));
  const agent = data?.agents.find((a) => a.id === rev?.agent);
  const d = draft ?? rev ?? initial(data);
  const docs = refs.data?.documents.filter((i) => !i.archived) ?? [];
  const current = rev?.id === agent?.published && !!rev;
  function edit(patch: Partial<Definition>) {
    set({ ...d, ...patch });
    changed(true);
    say("");
  }
  function load(v?: Revision, copy?: Definition) {
    if (dirty && !window.confirm("Replace this unsaved draft?")) return;
    select(v);
    desk.remember(v ? "revision-" + v.id : "new");
    fresh(!v);
    set(copy);
    changed(!!copy);
    show("Compose");
    say("");
    write("");
  }
  async function save() {
    const r = await post<Revision>({
      op: "save",
      ...d,
      agent: rev?.agent ?? null,
      head: agent?.head,
    });
    if (r) {
      select(r);
      desk.remember("revision-" + r.id);
      set(undefined);
      changed(false);
      fresh(false);
      say("Saved " + r.name + " · v" + r.version);
      show("Try agent");
    }
  }
  async function publish(r: Revision, on: boolean) {
    const s = await post({ op: on ? "publish" : "unpublish", revision: r.id });
    if (s)
      say(
        on
          ? "Published v" + r.version + " to your local workspace."
          : "Publication removed.",
      );
  }
  if (data && pinned && !requested && !isNew && !selected)
    return (
      <div className="workspace-page wb">
        <div className="wb-main">
          {" "}
          <MissingRecord
            kind="Agent version"
            action="Show available agents"
            reset={() => {
              desk.go("agents");
            }}
          />
        </div>
      </div>
    );
  return (
    <Frame
      loading={!data || !refs.data}
      retry={() => desk.load()}
      category="Build / Agents & prompts"
      title="Agent studio"
      description="Create a reusable task, attach sources and run a saved version."
      tools={
        <button className="primary" onClick={() => load()}>
          <Plus />
          New agent
        </button>
      }
      busy={refreshing || busy}
      error={error || refs.error}
    >
      <RecordSplit label="agents" active={desk.entry}>
        <aside className="wb-stack">
          <section className="wb-card wb-list">
            <div className="wb-row">
              <h3>Your agents</h3>
              <code>{data?.agents.length ?? 0}</code>
            </div>
            <input
              aria-label="Filter agents"
              value={q}
              onChange={(e) => filter(e.target.value)}
              placeholder="Find by name"
            />
            {data?.agents
              .filter((a) => a.name.toLowerCase().includes(q.toLowerCase()))
              .map((a) => (
                <button
                  key={a.id}
                  aria-pressed={a.id === rev?.agent}
                  onClick={() => load(a.versions[0])}
                >
                  <Bot />
                  <span>
                    <b>{a.name}</b>
                    <small>
                      Latest v{a.head} ·{" "}
                      {a.published
                        ? "Published v" +
                          a.versions.find((v) => v.id === a.published)?.version
                        : "Private draft"}
                    </small>
                  </span>
                </button>
              ))}
            {!data?.agents.length && (
              <p>Save your first agent to see its versions here.</p>
            )}
          </section>
          <section className="wb-card wb-list">
            <h3>Start from a recipe</h3>
            {templates.map(([name, project, prompt]) => (
              <button
                key={name}
                onClick={() =>
                  load(undefined, { ...blank, project, prompt, name })
                }
              >
                <SquareDashed />
                <span>
                  <b>{name}</b>
                  <small>{kinds[project]}</small>
                </span>
              </button>
            ))}
          </section>
        </aside>
        <div className="wb-stack">
          <div className="wb-row">
            <Tabs
              tabs={
                [
                  "Compose",
                  "Try agent",
                  "Versions",
                  "Compare",
                  "Tools",
                ] as const
              }
              value={tab}
              onChange={(tab) => {
                show(tab);
                desk.remember(
                  tab === "Tools"
                    ? "tools"
                    : rev
                      ? "revision-" + rev.id
                      : undefined,
                );
              }}
            />
            {rev?.project === "assistant" && !dirty && (
              <button onClick={() => desk.jump("chat", rev.id)}>
                <MessagesSquare />
                Chat with v{rev.version}
              </button>
            )}
            <small>
              {dirty
                ? "Unsaved changes"
                : rev
                  ? "v" + rev.version + (current ? " · Published" : " · Saved")
                  : "New draft"}
            </small>
          </div>
          {notice && (
            <div role="status" className="wb-notice">
              {notice}
            </div>
          )}
          {created && rev && rev.project === created[1] && !dirty && (
            <button
              onClick={() =>
                desk.jump("experiments", "dataset-" + created[2] + "-" + rev.id)
              }
            >
              Test on this dataset <ArrowUpRight />
            </button>
          )}
          {tab === "Compose" ? (
            <>
              <div className="wb-route">
                {(
                  [
                    [PencilLine, kinds[d.project]],
                    [
                      BookOpen,
                      d.tools.length +
                        (d.tools.length === 1 ? " read tool" : " read tools"),
                    ],
                    [BrainCircuit, desk.box?.examples ? "Example" : "Gemini"],
                    [ShieldCheck, d.judge ? "Checks + judge" : "Field checks"],
                  ] as const
                ).map(([Icon, label], i) => (
                  <div key={i}>
                    <Icon />
                    <span>{label}</span>
                  </div>
                ))}
              </div>
              <section className="wb-card wb-stack">
                <div className="wb-two">
                  <label>
                    Agent name
                    <input
                      disabled={!!rev}
                      maxLength={80}
                      value={d.name}
                      placeholder="My research assistant"
                      onChange={(e) => edit({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    Task
                    <select
                      disabled={!!rev}
                      value={d.project}
                      onChange={(e) => {
                        const project = e.target.value as Kind;
                        edit({
                          project,
                          fields: [],
                          template: undefined,
                          prompt: data?.prompts[project] ?? "",
                        });
                      }}
                    >
                      {Object.entries(kinds).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <Instructions draft={d} change={edit} />
                {d.project === "assistant" && (
                  <div className="wb-stack">
                    <div className="wb-row">
                      <b>Output fields</b>
                      <small>JSON · text</small>
                    </div>
                    <div className="wb-row start">
                      <code>answer</code>
                      <code>citation</code>
                      {d.fields.map((k) => (
                        <button
                          className="wb-pill"
                          key={k}
                          onClick={() => edit({ fields: flag(d.fields, k) })}
                        >
                          {k} ×
                        </button>
                      ))}
                    </div>
                    <form
                      className="wb-row start"
                      onSubmit={(e) => {
                        e.preventDefault();
                        edit({ fields: [...d.fields, field] });
                        write("");
                      }}
                    >
                      <input
                        aria-label="Custom field"
                        placeholder="e.g. next_action"
                        pattern="[a-z][a-z0-9_]{0,31}"
                        value={field}
                        onChange={(e) => write(e.target.value)}
                      />
                      <button
                        disabled={
                          !field ||
                          d.fields.length >= 6 ||
                          [...d.fields, "answer", "citation"].includes(field)
                        }
                      >
                        <Plus />
                        Add field
                      </button>
                    </form>
                  </div>
                )}
                <h3>Read tools</h3>
                {Object.entries(data?.tools ?? {}).map(([key, label]) => (
                  <div key={key}>
                    <label className="wb-check">
                      <input
                        type="checkbox"
                        checked={d.tools.includes(key)}
                        onChange={() => edit({ tools: flag(d.tools, key) })}
                      />
                      {label}
                    </label>
                    {key === "knowledge" && d.tools.includes(key) && (
                      <div className="wb-indent">
                        {docs.map((doc) => (
                          <label key={doc.id} className="wb-check">
                            <input
                              type="checkbox"
                              checked={d.documents.includes(doc.id)}
                              onChange={() =>
                                edit({ documents: flag(d.documents, doc.id) })
                              }
                            />
                            {doc.title} · {doc.chunks} passages
                          </label>
                        ))}
                        {d.documents
                          .filter((id) => !docs.some((doc) => doc.id === id))
                          .map((id) => (
                            <button
                              key={id}
                              onClick={() =>
                                edit({ documents: flag(d.documents, id) })
                              }
                            >
                              Detach unavailable source D{id}
                            </button>
                          ))}
                        {!docs.length && (
                          <p>
                            Index a document in Knowledge base to attach it
                            here.
                          </p>
                        )}
                        <a
                          href="/?view=knowledge"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open knowledge base <ArrowUpRight />
                        </a>
                      </div>
                    )}
                  </div>
                ))}
                <label className="wb-check">
                  <input
                    type="checkbox"
                    checked={d.judge}
                    onChange={() => edit({ judge: !d.judge })}
                  />
                  {desk.box?.examples
                    ? "Include a scripted judge score"
                    : "Score each result with a second Gemini call"}
                </label>
                <Profiles
                  models={data?.models}
                  current={d}
                  change={edit}
                  judge={d.judge}
                />
                <label>
                  Version note
                  <input
                    maxLength={160}
                    placeholder="What changed?"
                    value={d.note}
                    onChange={(e) => edit({ note: e.target.value })}
                  />
                </label>
                <div className="wb-row end">
                  {rev && (
                    <>
                      <button onClick={() => saveFile("relay-agent", d)}>
                        <Download />
                        Export
                      </button>
                      <button
                        onClick={() => {
                          if (!dirty)
                            load(undefined, {
                              ...d,
                              name: (d.name + " copy").slice(0, 80),
                            });
                        }}
                        disabled={dirty}
                      >
                        <Copy />
                        Make a copy
                      </button>
                    </>
                  )}
                  <button
                    className="primary"
                    disabled={
                      busy ||
                      !d.name.trim() ||
                      !d.prompt.trim() ||
                      (!!rev && !dirty && rev.version === agent?.head)
                    }
                    onClick={save}
                  >
                    <Save />
                    {rev ? "Save version" : "Save agent"}
                  </button>
                </div>
              </section>
            </>
          ) : tab === "Tools" ? (
            <ToolBench desk={desk} docs={docs} />
          ) : !rev || dirty ? (
            <div className="wb-card wb-empty">
              <Bot />
              <h3>Save this version first</h3>
              <p>A saved version pins its prompt, tools and output fields.</p>
              <button onClick={() => show("Compose")}>Back to editor</button>
            </div>
          ) : tab === "Compare" && agent ? (
            <Compare
              desk={desk}
              agent={agent}
              current={rev}
              docs={refs.data?.documents ?? []}
              key={agent.id}
            />
          ) : tab === "Try agent" ? (
            <>
              <div className="wb-row">
                <b>{current ? "Published locally" : "Ready for testing"}</b>
                <button disabled={busy} onClick={() => publish(rev, !current)}>
                  <GitBranch />
                  {current ? "Unpublish" : "Publish version"}
                </button>
              </div>
              <TryAgent desk={desk} agent={rev} key={rev.id} />
            </>
          ) : (
            agent?.versions.map((v) => (
              <section key={v.id} className="wb-card wb-stack">
                <div className="wb-row">
                  <h3>
                    v{v.version} {v.id === agent.published && " · Published"}
                  </h3>
                  <small>{stamp(v.created)}</small>
                </div>
                {v.note && <b>{v.note}</b>}
                <p>{v.prompt}</p>
                <code>
                  {v.model || "Workspace model"}
                  {v.judge
                    ? " · Judge " + (v.judge_model ?? v.model ?? "default")
                    : ""}
                </code>
                {v.rubric && v.judge && <p>Rubric · {v.rubric}</p>}
                <small>
                  {v.tools.join(" · ") || "No optional tools"} ·{" "}
                  {v.judge ? "Judge enabled" : "Checks only"}
                </small>
                <div className="wb-row start">
                  <button onClick={() => load(v)}>Open v{v.version}</button>
                  <button
                    onClick={() => {
                      load(v);
                      show("Try agent");
                    }}
                  >
                    <Play />
                    Test
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => publish(v, v.id !== agent.published)}
                  >
                    {v.id === agent.published
                      ? "Unpublish"
                      : "Publish v" + v.version}
                  </button>
                </div>
              </section>
            ))
          )}
        </div>
      </RecordSplit>
    </Frame>
  );
}
