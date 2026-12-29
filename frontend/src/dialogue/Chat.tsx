import RecordSplit from "../workbench/RecordSplit";
import { useState, useRef, useEffect } from "react";
import {
  Archive,
  ArchiveRestore,
  Download,
  LoaderCircle,
  MessageSquare,
  MessagesSquare,
  Plus,
  ScanSearch,
  Send,
  Settings2,
} from "lucide-react";
import { api } from "../api";
import { useData, type PageProps } from "../operations/shared";
import {
  Frame,
  MissingRecord,
  saveFile,
  type Registry,
  type Revision,
} from "../workbench/shared";
import { versionName } from "../evaluate/types";
import Answer, { type Turn } from "./Answer";
import "./chat.css";
type Preview = { data: object; signature: string; memory: number };
type Item = {
  id: number;
  title: string;
  name: string;
  revision: number;
  version: number;
  size: number;
  archived: boolean;
};
type Thread = Item & {
  config: Revision;
  turns: Turn[];
  parent?: number;
  inherited: { id: number; question: string; answer: string }[];
};
export default function Chat({ desk }: PageProps) {
  const { data, refreshing, post, busy, error } = useData<{ threads: Item[] }>(
    "dialogues",
    desk,
  );
  const registry = useData<Registry>("registry", desk);
  const starter = desk.entry?.startsWith("starter-");
  const [thread, show] = useState<Thread>(),
    [preview, inspect] = useState<Preview>(),
    [version, pick] = useState<number>(
      Number(desk.entry?.replace(/^starter-/, "")) || 0,
    ),
    [message, write] = useState(
      starter
        ? "My parcel arrived damaged yesterday. What should I provide?"
        : "",
    );
  const [archive, filter] = useState(false),
    [loading, wait] = useState(false),
    [memory, remember] = useState(3),
    [problem, warn] = useState("");
  const [included, selectTurns] = useState<number[]>(),
    [fork, chooseFork] = useState(0);
  const [settings, toggle] = useState(false),
    [title, rename] = useState("");
  const composer = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const available =
    registry.data?.agents.filter((a) => a.project === "assistant") ?? [];
  const agents = available.flatMap((a) => a.versions);
  const requested = agents.find((r) => r.id === version);
  const agent =
    thread?.config ??
    requested ??
    agents.find((r) => available.some((a) => a.published === r.id)) ??
    agents[0];
  const threads = data?.threads.filter((x) => x.archived === archive) ?? [];
  const prior = thread
    ? [
        ...thread.inherited,
        ...thread.turns
          .filter((t) => t.run.passed)
          .map((t) => ({
            id: t.run.id,
            question: t.question,
            answer: String(t.run.output.answer),
          })),
      ]
    : [];
  const automatic = memory ? prior.slice(-memory).map((t) => t.id) : [];
  const selection = included ?? automatic;
  const other = agents.filter(
    (r) => r.agent === thread?.config.agent && r.id !== thread?.revision,
  );
  const task = {
    include: included,
    thread: thread?.id,
    revision: agent?.id,
    text: message,
    memory,
  };
  const last = !archive && threads[0];
  const disabled = loading || busy;
  const target = desk.entry?.match(/^thread-(\d+)$/)?.[1];
  const opening = useRef<AbortController | undefined>(undefined);
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || desk.entry || !desk.box?.examples || !data) return;
    resumed.current = true;
    const recent = data.threads.find((t) => !t.archived);
    if (recent && !message && !thread) void open(recent.id);
  }, [desk.entry, desk.box?.examples, data]);
  function update(text: string) {
    write(text);
    inspect(undefined);
  }
  function display(t?: Thread) {
    show(t);
    selectTurns(undefined);
    chooseFork(0);
    desk.remember(t ? "thread-" + t.id : undefined);
    rename(t?.title ?? "");
    update("");
    toggle(false);
    warn("");
    if (t) {
      pick(t.revision);
      filter(t.archived);
    }
    requestAnimationFrame(() => {
      const stack = list.current;
      if (stack) stack.scrollTop = stack.scrollHeight;
    });
  }
  async function open(id: number) {
    opening.current?.abort();
    const ctrl = new AbortController();
    opening.current = ctrl;
    wait(true);
    warn("");
    try {
      const result = await api<Thread>(
        "dialogues?id=" + id,
        undefined,
        ctrl.signal,
      );
      if (!ctrl.signal.aborted) display(result);
    } catch (e) {
      if (!ctrl.signal.aborted)
        warn("Could not open that conversation. " + (e as Error).message);
    } finally {
      if (!ctrl.signal.aborted) wait(false);
    }
  }
  useEffect(() => {
    if (target) void open(Number(target));
    return () => opening.current?.abort();
  }, [target]);
  async function action(op: string) {
    const next = await post<Thread>({
      op,
      ...task,
      title,
      signature: preview?.signature,
    });
    if (next) display(next);
  }
  async function previewMessage() {
    if (!disabled && message.trim())
      inspect(await post<Preview>({ op: "preview", ...task }, false));
  }
  return (
    <Frame
      loading={!data || !registry.data || (loading && !thread)}
      retry={() => desk.load()}
      category="Build / Try a conversation"
      title="Agent chat"
      description={
        desk.box?.examples
          ? "Chat with a saved assistant using scripted replies. Inspect the exact messages and references."
          : "Chat with a saved assistant. Inspect exactly which messages and references go to Gemini."
      }
      busy={refreshing || disabled}
      error={problem || error || registry.error}
      tools={
        <button
          className="primary"
          disabled={disabled}
          onClick={() => {
            if (!requested) pick(0);
            display();
            filter(false);
          }}
        >
          <Plus />
          New chat
        </button>
      }
    >
      <RecordSplit label="chats" active={target}>
        <aside className="wb-card wb-list">
          <div className="wb-row">
            <h3>Chats</h3>
            <label className="wb-check">
              <input
                type="checkbox"
                checked={archive}
                onChange={(e) => filter(e.target.checked)}
              />
              Archived
            </label>
          </div>
          {threads.map((t) => (
            <button
              key={t.id}
              disabled={disabled}
              aria-pressed={thread?.id === t.id}
              onClick={() => open(t.id)}
            >
              <MessageSquare />
              <span>
                <b title={t.title}>
                  {t.title.length > 52 ? t.title.slice(0, 51) + "…" : t.title}
                </b>
                <small>
                  {t.name} · v{t.version} · {t.size} turns
                </small>
              </span>
            </button>
          ))}
          {!threads.length && (
            <p>
              Your {archive ? "archived" : "saved"} conversations will appear
              here.
            </p>
          )}
        </aside>
        {version && !requested && !thread ? (
          <MissingRecord
            kind="Chat assistant"
            action="Choose an available assistant"
            reset={() => {
              pick(0);
              display();
              desk.go("chat");
            }}
          />
        ) : agent ? (
          <section className="wb-stack wb-card">
            <header className="wb-row">
              {thread ? (
                <h3>{thread.title}</h3>
              ) : (
                <select
                  disabled={disabled}
                  aria-label="Chat agent"
                  value={agent.id}
                  onChange={(e) => {
                    pick(Number(e.target.value));
                    desk.remember(e.target.value);
                    inspect(undefined);
                  }}
                >
                  {agents.map((a) => (
                    <option value={a.id} key={a.id}>
                      {versionName(a)} · {a.model || "Default"}
                    </option>
                  ))}
                </select>
              )}
              <div className="wb-row">
                <button
                  aria-label="Chat settings"
                  aria-expanded={settings}
                  onClick={() => toggle(!settings)}
                >
                  <Settings2 />
                </button>
                {thread && (
                  <>
                    <button
                      aria-label="Export chat"
                      onClick={() =>
                        saveFile("relay-chat-" + thread.id, thread)
                      }
                    >
                      <Download />
                    </button>
                    <button
                      disabled={disabled}
                      onClick={() =>
                        action(thread.archived ? "restore" : "archive")
                      }
                    >
                      {thread.archived ? (
                        <>
                          <ArchiveRestore />
                          Restore
                        </>
                      ) : (
                        <>
                          <Archive />
                          Archive
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            </header>
            {thread?.parent && (
              <button onClick={() => open(thread.parent!)}>
                Source conversation #{thread.parent} · {thread.inherited.length}{" "}
                inherited turns
              </button>
            )}
            {thread && !!prior.length && (
              <details className="wb-indent">
                <summary>
                  Conversation memory · {selection.length} selected
                </summary>
                <p>
                  Only checked turns are available. Choose up to {memory}. Your
                  next preview shows the text separately from retrieved
                  passages.
                </p>
                {prior.slice(-60).map((turn) => (
                  <label className="wb-check" key={turn.id}>
                    <input
                      type="checkbox"
                      aria-label={"Include turn #" + turn.id}
                      disabled={
                        disabled ||
                        (!selection.includes(turn.id) &&
                          selection.length >= memory)
                      }
                      checked={selection.includes(turn.id)}
                      onChange={() => {
                        selectTurns(
                          selection.includes(turn.id)
                            ? selection.filter((n) => n !== turn.id)
                            : [...selection, turn.id],
                        );
                        inspect(undefined);
                      }}
                    />
                    #{turn.id} · {turn.question.slice(0, 120)}
                  </label>
                ))}
                <div className="wb-row start">
                  <button
                    onClick={() => {
                      selectTurns(undefined);
                      inspect(undefined);
                    }}
                  >
                    Use recent turns
                  </button>
                  <button
                    onClick={() => {
                      selectTurns([]);
                      inspect(undefined);
                    }}
                  >
                    Exclude all
                  </button>
                </div>
                {!!other.length && (
                  <div className="wb-row">
                    <label>
                      Continue with version
                      <select
                        value={fork || other[0].id}
                        onChange={(e) => chooseFork(+e.target.value)}
                      >
                        {other.map((r) => (
                          <option value={r.id} key={r.id}>
                            {versionName(r)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      disabled={disabled}
                      onClick={async () => {
                        const branch = await post<Thread>({
                          op: "fork",
                          thread: thread.id,
                          revision: fork || other[0].id,
                          include: selection,
                        });
                        if (branch) display(branch);
                      }}
                    >
                      Start linked chat
                    </button>
                  </div>
                )}
              </details>
            )}
            {settings && (
              <div className="wb-indent">
                {thread && (
                  <div className="wb-row">
                    <input
                      aria-label="Chat title"
                      value={title}
                      maxLength={120}
                      onChange={(e) => rename(e.target.value)}
                    />
                    <button
                      disabled={disabled || !title.trim()}
                      onClick={() => action("rename")}
                    >
                      Rename
                    </button>
                  </div>
                )}
                <b>
                  {versionName(agent)} · {agent.model || "Workspace model"}
                </b>
                <p>{agent.prompt}</p>
                {last && !message && !version && (
                  <button
                    className="chat-resume"
                    disabled={disabled}
                    onClick={() => open(last.id)}
                  >
                    <span>
                      Resume last chat · {last.size}{" "}
                      {last.size === 1 ? "turn" : "turns"}
                    </span>
                    <b>{last.title}</b>
                  </button>
                )}
                <code>{agent.tools.join(" · ") || "No optional tools"}</code>
                <p>
                  The latest 60 turns are displayed. Earlier questions remain
                  local. Archiving hides a thread from the active list.
                </p>
              </div>
            )}
            {thread ? (
              <div className="chat-scroll wb-stack" ref={list}>
                {thread.turns.map((t) => (
                  <Answer
                    key={t.run.id}
                    desk={desk}
                    turn={t}
                    reuse={(text) => {
                      update(text);
                      composer.current?.focus();
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="chat-welcome">
                <MessagesSquare />
                <h3>Ask {agent.name}</h3>
                <p>{agent.prompt}</p>
                {last && !message && !version && (
                  <button
                    className="chat-resume"
                    disabled={disabled}
                    onClick={() => open(last.id)}
                  >
                    <span>
                      Resume last chat · {last.size}{" "}
                      {last.size === 1 ? "turn" : "turns"}
                    </span>
                    <b>{last.title}</b>
                  </button>
                )}
              </div>
            )}
            {!thread?.archived && (
              <>
                <div className="wb-row">
                  <small>
                    {versionName(agent)} ·{" "}
                    {agent.judge ? "Generation + judge" : "One generation"}
                  </small>
                  <label className="chat-memory">
                    Context
                    <select
                      aria-label="Chat memory"
                      disabled={disabled}
                      value={memory}
                      onChange={(e) => {
                        remember(Number(e.target.value));
                        selectTurns(undefined);
                        inspect(undefined);
                      }}
                    >
                      {[0, 1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>
                          {n
                            ? "Up to " +
                              n +
                              " prior " +
                              (n === 1 ? "turn" : "turns")
                            : "Current input only"}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <textarea
                  ref={composer}
                  aria-label="Message"
                  rows={3}
                  value={message}
                  maxLength={6000}
                  disabled={disabled}
                  placeholder="Ask a question or follow up…"
                  onChange={(e) => update(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      void previewMessage();
                    }
                  }}
                />
                {preview ? (
                  <div className="wb-stack">
                    <details open>
                      <summary>
                        Context · {preview.memory} prior{" "}
                        {preview.memory === 1 ? "turn" : "turns"}
                      </summary>
                      <pre>{JSON.stringify(preview.data, null, 2)}</pre>
                    </details>
                    <div className="wb-row">
                      <p>
                        {desk.box?.examples
                          ? "Use this context for a scripted reply. No input goes to Google."
                          : "Send this context and the saved instructions to Google."}
                      </p>
                      <button
                        className="primary"
                        disabled={disabled}
                        onClick={() => action("send")}
                      >
                        {busy ? <LoaderCircle className="spin" /> : <Send />}
                        {desk.box?.examples ? "Send example" : "Send to Gemini"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="wb-row">
                    <p>
                      Questions and replies are saved locally. Only checked
                      previous answers are included.
                    </p>
                    <button
                      disabled={disabled || !message.trim()}
                      onClick={previewMessage}
                    >
                      <ScanSearch />
                      Preview message
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        ) : (
          <div className="wb-card wb-empty">
            <MessagesSquare />
            <h3>Create your first chat assistant</h3>
            <p>
              Save a custom assistant in Agent studio. Attach a document there
              if you want grounded answers.
            </p>
            <button onClick={() => desk.go("agents")}>
              Create an assistant
            </button>
          </div>
        )}
      </RecordSplit>
    </Frame>
  );
}
