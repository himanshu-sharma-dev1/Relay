import { useState, useRef, useEffect } from "react";
import {
  Users,
  ShieldCheck,
  UserRoundPlus,
  UserRoundCog,
  X,
  ArrowUpRight,
  CircleAlert,
} from "lucide-react";
import { title } from "../api";
import { Page, useData, SearchBox, type PageProps } from "./shared";
import "./team.css";
import ClientAccess from "./ClientAccess";

type Member = {
  id: number;
  username: string;
  role: string;
  version: number;
  active: boolean;
  disabled?: boolean;
  assigned: number;
  routes: number;
};
type Edit = {
  member?: Member;
  operation: "add" | "suspend" | "role" | "restore";
  role: string;
  username: string;
};
const roles = ["viewer", "operator", "reviewer"];
const actions = {
  add: "Grant access",
  suspend: "Suspend access",
  role: "Change role",
  restore: "Restore access",
};
export default function Team({ desk }: PageProps) {
  const box = desk.box!;
  const { data, error, busy, post } = useData<{ members: Member[] }>(
    "team",
    desk,
  );
  const [query, search] = useState(""),
    [message, say] = useState(""),
    [form, edit] = useState<Edit>();
  const modal = useRef<HTMLDialogElement>(null);
  const manager = box.role === "manager";
  const personal = manager && box.personal;
  const [showError, setError] = useState(false);
  const people =
    data?.members.filter((m) =>
      m.username.toLowerCase().includes(query.toLowerCase()),
    ) ?? [];
  useEffect(() => {
    if (form && !modal.current?.open) modal.current?.showModal();
  }, [form]);
  function start(operation: Edit["operation"], member?: Member) {
    setError(false);
    say("");
    edit({
      operation,
      member,
      username: member?.username || "",
      role: member?.role || "viewer",
    });
  }
  function close() {
    modal.current?.close();
    edit(undefined);
  }
  async function submit() {
    if (!form) return;
    setError(true);
    const response = await post<{ released: number; paused: number }>({
      operation: form.operation,
      username: form.username.trim(),
      role: form.role,
      id: form.member?.id,
      version: form.member?.version,
    });
    if (response) {
      close();
      say(
        "Access updated for " +
          form.username +
          " · " +
          response.released +
          " assignments released · " +
          response.paused +
          " rules paused",
      );
    }
  }
  const removes =
    form?.operation === "suspend" ||
    (form?.operation === "role" && form.role === "viewer");
  const simulated = box.role === "demo";
  return (
    <Page
      desk={desk}
      title="Team access"
      error={!form ? error : ""}
      loading={!data}
      subtitle={
        simulated
          ? "The sandbox uses two simulated roles. Live workspaces use separate signed-in accounts."
          : box.role === "snapshot"
            ? "This private comparison is visible only in your session."
            : "Accounts and open assignments for " + box.workspace + "."
      }
      tools={
        personal ? (
          <button className="primary" onClick={() => desk.go("developer")}>
            Connect an app <ArrowUpRight />
          </button>
        ) : manager ? (
          <button
            className="primary"
            disabled={!data || busy}
            onClick={() => start("add")}
          >
            <UserRoundPlus />
            Add member
          </button>
        ) : undefined
      }
    >
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      <div className="team-grid">
        <section className="panel people">
          <div className="between">
            <h3>
              <Users />
              Members <code>{people.length}</code>
            </h3>
            <SearchBox
              value={query}
              set={search}
              placeholder="Find a teammate"
            />
          </div>
          {people.map((m) => (
            <article key={m.id} className="person">
              <div className="person-title">
                <span className="avatar">
                  {m.username.slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <b>
                    {m.username}
                    {box.actor === m.username ? " · You" : ""}
                  </b>
                  <small>
                    {title(m.role)}
                    {m.disabled
                      ? " · Disabled account"
                      : !m.active
                        ? " · Suspended"
                        : ""}
                  </small>
                </div>
              </div>
              <div className="inline">
                <button
                  className="plain"
                  disabled={!m.assigned}
                  onClick={() =>
                    desk.go("inbox", { q: "assigned:" + m.username })
                  }
                >
                  {m.assigned} assigned {m.assigned > 0 && <ArrowUpRight />}
                </button>
                <span>
                  {m.routes} active {m.routes === 1 ? "rule" : "rules"}
                </span>
              </div>
              {manager &&
                m.role !== "manager" &&
                m.username !== box.actor &&
                !m.disabled && (
                  <div className="inline">
                    {m.active && (
                      <button
                        aria-label={"Edit role for " + m.username}
                        onClick={() => start("role", m)}
                      >
                        <UserRoundCog />
                        Edit role
                      </button>
                    )}
                    <button
                      onClick={() => start(m.active ? "suspend" : "restore", m)}
                    >
                      {m.active ? "Suspend" : "Restore"}
                    </button>
                  </div>
                )}
            </article>
          ))}
          {!people.length && (
            <p className="hint">
              {query
                ? "No matching teammates."
                : "There are no shared accounts here."}
            </p>
          )}
        </section>
        <section className="panel role-guide">
          <h3>
            <ShieldCheck />
            Permissions
          </h3>
          <dl>
            <dt>Viewer</dt>
            <dd>
              Inspect enquiries, reports and history. Test synthetic scenarios.
            </dd>
            <dt>Operator</dt>
            <dd>
              Investigate, triage, recheck destinations and manage routing rules
              and test suites.
            </dd>
            <dt>Reviewer</dt>
            <dd>
              Can approve another account’s proposal in shared training.
              Approval exercises are limited to the sandbox.
            </dd>
            <dt>Manager</dt>
            <dd>
              Manage existing accounts in this workspace. Only the server
              administrator can grant manager access.
            </dd>
          </dl>
        </section>
      </div>
      {personal && <ClientAccess desk={desk} />}
      <dialog
        ref={modal}
        className="team-form"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => edit(undefined)}
      >
        {form && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="between">
              <h2>{actions[form.operation]}</h2>
              <button
                type="button"
                className="plain"
                aria-label="Close member settings"
                disabled={busy}
                onClick={close}
              >
                <X />
              </button>
            </div>
            <p>Workspace · {box.workspace}</p>
            {form.operation === "add" ? (
              <>
                <label>
                  Existing username
                  <input
                    autoComplete="off"
                    maxLength={150}
                    required
                    value={form.username}
                    onChange={(e) =>
                      edit({ ...form, username: e.target.value })
                    }
                  />
                </label>
                <p className="hint">
                  This grants access to existing workspace records immediately.
                  No invitation is sent.
                </p>
              </>
            ) : (
              <p>
                <b>{form.username}</b> · {form.member?.role}
              </p>
            )}
            {["add", "role"].includes(form.operation) && (
              <label>
                Workspace role
                <select
                  value={form.role}
                  onChange={(e) => edit({ ...form, role: e.target.value })}
                >
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {title(r)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {removes && (
              <p className="access-warning">
                <CircleAlert />
                All open assignments for this account will be released and its
                routing rules paused. This applies to the selected workspace
                only.
              </p>
            )}
            {form.operation === "restore" && (
              <p>Previous assignments and paused rules stay unchanged.</p>
            )}
            {showError && error && <p role="alert">{error}</p>}
            <button
              className="primary"
              disabled={
                busy ||
                !form.username.trim() ||
                (form.operation === "role" && form.member?.role === form.role)
              }
              type="submit"
            >
              {actions[form.operation]}
            </button>
          </form>
        )}
      </dialog>
    </Page>
  );
}
