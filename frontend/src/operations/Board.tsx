import { useEffect, useState } from "react";
import {
  CircleAlert,
  ArrowUpRight,
  Columns3,
  List,
  Check,
  Clock,
  Download,
  SlidersHorizontal,
} from "lucide-react";
import { heading, stamp, title } from "../api";
import { Tag } from "../Identity";
import {
  useData,
  Page,
  SearchBox,
  openCase,
  mutable,
  csvDownload,
  type BoardData,
  type Card,
  type PageProps,
} from "./shared";

const phases = [
  ["open", "Open"],
  ["working", "In progress"],
  ["escalated", "Escalated"],
  ["snoozed", "Snoozed"],
] as const;
export const priorities = ["critical", "high", "normal", "low"];
const actions = {
  acknowledge: "Acknowledge",
  assign: "Assign",
  escalate: "Escalate",
  priority: "Set priority",
  snooze: "Snooze",
  resume: "Reopen",
  tag: "Set tag",
  note: "Add note",
} as const;
type Action = keyof typeof actions;
function deadline(item: Card) {
  if (item.phase === "snoozed") return "Until " + stamp(item.snoozedUntil);
  if (item.acknowledged) return "Ack · " + stamp(item.acknowledged);
  return item.due
    ? (item.overdue ? "Overdue · " : "Due · ") + stamp(item.due)
    : "No deadline";
}

export default function Board({ desk }: PageProps) {
  const { data, error, busy, post } = useData<BoardData>("board", desk);
  const [selected, setSelected] = useState<number[]>([]),
    [query, search] = useState(""),
    [scope, setScope] = useState("all"),
    [priority, setPriority] = useState("");
  const [layout, show] = useState<"board" | "list">("board");
  const [operation, setAction] = useState<Action>("acknowledge"),
    [value, setValue] = useState(""),
    [notice, setNotice] = useState("");
  const items = data?.items ?? [];
  const visible = items
    .filter(
      (i) =>
        (!priority || priority === i.priority) &&
        (scope === "all" ||
          (scope === "overdue" && i.overdue) ||
          (scope === "mine" && i.owner === desk.box?.actor) ||
          (scope === "unassigned" && !i.owner)) &&
        [i.key, i.tag, i.status, i.owner, i.branch, heading(i)]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort(
      (a, b) => priorities.indexOf(a.priority) - priorities.indexOf(b.priority),
    );
  const picked = visible.filter((i) => selected.includes(i.id));
  const options =
    operation === "assign"
      ? ["", ...(data?.operators ?? [])]
      : operation === "priority"
        ? priorities
        : operation === "snooze"
          ? ["15", "60", "240", "1440"]
          : null;
  useEffect(() => setSelected([]), [data, query, priority, scope]);
  function toggle(id: number) {
    setSelected((ids) =>
      ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
    );
    setNotice("");
  }
  async function apply() {
    const refs = picked.map(({ id, version, revision }) => ({
      id,
      version,
      revision,
    }));
    const result = await post<{ changed: number }>({
      items: refs,
      operation,
      value,
    });
    if (result) {
      setSelected([]);
      setNotice(actions[operation] + " · " + result.changed + " updated");
      setValue("");
    }
  }
  function download() {
    csvDownload("relay-incidents", [
      [
        "Enquiry",
        "Branch",
        "Outcome",
        "Priority",
        "Workflow state",
        "Owner",
        "Tag",
        "Opened UTC",
        "Due UTC",
        "Acknowledged UTC",
        "Overdue",
      ],
      ...visible.map((i) => [
        i.key,
        i.branch,
        i.status,
        i.priority,
        i.phase,
        i.owner,
        i.tag,
        i.opened,
        i.due,
        i.acknowledged,
        i.overdue ? "yes" : "no",
      ]),
    ]);
  }
  function card(item: Card) {
    const checked = selected.includes(item.id);
    return (
      <article key={item.id} className={"ticket " + (checked ? "picked" : "")}>
        <div className="between">
          <div className="inline">
            {mutable(desk) && (
              <input
                aria-label={"Select " + item.key}
                type="checkbox"
                checked={checked}
                onChange={() => toggle(item.id)}
              />
            )}
            <code>{item.key}</code>
          </div>
          <span className={"priority " + item.priority}>
            {title(item.priority)}
          </span>
        </div>
        <button
          className="ticket-link"
          onClick={() => openCase(desk, item.key, item.id)}
        >
          {heading(item)}
          <ArrowUpRight />
        </button>
        <div className="inline labels">
          <Tag status={item.status} />
          {item.tag && <small>{item.tag}</small>}
          {layout === "list" && <small>{title(item.phase)}</small>}
        </div>
        <small className="ticket-owner">
          {item.owner || "Unassigned"} · {title(item.branch)}
        </small>
        <small className={item.overdue ? "late" : ""}>
          {item.overdue ? <CircleAlert /> : <Clock />}
          {deadline(item)}
        </small>
      </article>
    );
  }
  return (
    <Page
      desk={desk}
      title="Incident board"
      subtitle={
        data &&
        data.total +
          " unresolved · " +
          items.filter((i) => i.overdue).length +
          " past first-response target"
      }
      error={error}
      loading={!data}
      tools={
        <button disabled={!visible.length} onClick={download}>
          <Download />
          Export CSV
        </button>
      }
    >
      <div className="toolbar">
        <SearchBox
          value={query}
          set={search}
          placeholder="Find case, tag or owner"
        />
        <select
          aria-label="Assignment filter"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        >
          <option value="all">All incidents</option>
          <option value="mine">Assigned to me</option>
          <option value="overdue">Overdue</option>
          <option value="unassigned">Unassigned</option>
        </select>
        <select
          aria-label="Priority filter"
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
        >
          <option value="">All priorities</option>
          {priorities.map((p) => (
            <option key={p} value={p}>
              {title(p)}
            </option>
          ))}
        </select>
        <button
          className="icon"
          title="Board view"
          aria-label="Board view"
          aria-pressed={layout === "board"}
          onClick={() => show("board")}
        >
          <Columns3 />
        </button>
        <button
          className="icon"
          title="List view"
          aria-label="List view"
          aria-pressed={layout === "list"}
          onClick={() => show("list")}
        >
          <List />
        </button>
      </div>
      {mutable(desk) && (
        <div className="bulk toolbar">
          <label className="inline">
            <input
              type="checkbox"
              checked={
                picked.length > 0 &&
                picked.length === Math.min(visible.length, 100)
              }
              disabled={!visible.length}
              aria-label="Select visible incidents"
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? visible.slice(0, 100).map((i) => i.id)
                    : [],
                )
              }
            />
            {picked.length
              ? picked.length + " selected"
              : visible.length > 100
                ? "First 100"
                : "Select all"}
          </label>
          {picked.length ? (
            <>
              <select
                aria-label="Bulk action"
                value={operation}
                onChange={(e) => {
                  const action = e.target.value as Action;
                  setAction(action);
                  setValue(
                    action === "snooze"
                      ? "15"
                      : action === "priority"
                        ? "high"
                        : "",
                  );
                }}
              >
                {Object.entries(actions).map(([v, l]) => (
                  <option value={v} key={v}>
                    {l}
                  </option>
                ))}
              </select>
              {options && (
                <select
                  aria-label="Action value"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                >
                  {options.map((v) => (
                    <option key={v} value={v}>
                      {v
                        ? operation === "snooze"
                          ? v + " min"
                          : title(v)
                        : "Unassigned"}
                    </option>
                  ))}
                </select>
              )}
              {["note", "tag"].includes(operation) && (
                <input
                  aria-label="Action text"
                  value={value}
                  maxLength={operation === "tag" ? 32 : 180}
                  placeholder={
                    operation === "tag"
                      ? "Tag or blank to clear"
                      : "Internal note"
                  }
                  onChange={(e) => setValue(e.target.value)}
                />
              )}
              <button
                className="primary"
                disabled={
                  busy ||
                  picked.length > 100 ||
                  (operation === "note" && !value.trim())
                }
                onClick={apply}
              >
                <Check />
                Apply
              </button>
            </>
          ) : (
            <small>
              {notice ||
                "Select incidents to change priority, assign work or add notes."}
            </small>
          )}
        </div>
      )}
      {data && data.total > items.length && (
        <p className="hint">
          Showing the earliest {items.length} response targets.
        </p>
      )}
      {visible.length ? (
        layout === "list" ? (
          <div className="ticket-list">{visible.map(card)}</div>
        ) : (
          <div className="kanban">
            {phases.map(([phase, label]) => {
              const group = visible.filter((i) => i.phase === phase);
              return (
                <section key={phase} className={"lane " + phase}>
                  <div className="between">
                    <h3>
                      <i />
                      {label}
                    </h3>
                    <code>{group.length}</code>
                  </div>
                  {group.length ? (
                    group.map(card)
                  ) : (
                    <p className="hint">No incidents</p>
                  )}
                </section>
              );
            })}
          </div>
        )
      ) : (
        <div className="empty">
          <SlidersHorizontal />
          No incidents in this view.
        </div>
      )}
    </Page>
  );
}
