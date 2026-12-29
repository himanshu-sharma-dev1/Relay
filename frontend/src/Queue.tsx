import { useEffect, useRef, useState } from "react";
import {
  Search,
  SlidersHorizontal,
  X,
  UserRound,
  Clock3,
  SearchX,
  ArrowDown,
} from "lucide-react";
import { defaults, heading, labels, outcomes, stamp, type Filter } from "./api";
import { Tag } from "./Identity";
import type { Desk } from "./useInbox";
export default function Queue({ desk }: { desk: Desk }) {
  const { box, row, change, criteria, open, load, loading } = desk;
  const [expanded, expand] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const filters =
    criteria.branch !== "" ||
    criteria.period !== "all" ||
    outcomes.includes(criteria.status as (typeof outcomes)[number]);
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [criteria]);
  useEffect(() => {
    if (!desk.mobile && window.matchMedia("(max-width: 760px)").matches)
      list.current
        ?.querySelector<HTMLElement>("[aria-current=true]")
        ?.focus({ preventScroll: true });
  }, [desk.mobile]);
  if (!box) return null;
  return (
    <section className="queue" aria-label="Enquiry list">
      <div className="queue-head">
        <div className="inline">
          <div className="search">
            <Search />
            <input
              type="search"
              value={criteria.q}
              maxLength={180}
              aria-label="Search enquiries"
              placeholder="Search enquiries"
              onChange={(e) => change({ q: e.target.value })}
            />
            {!criteria.q && <kbd>/</kbd>}
          </div>
          <button
            className="icon"
            aria-label="Filters"
            aria-expanded={expanded}
            aria-pressed={filters}
            onClick={() => expand(!expanded)}
          >
            <SlidersHorizontal />
          </button>
        </div>
        {expanded && (
          <div className="filters">
            <select
              aria-label="Outcome"
              value={criteria.status}
              onChange={(e) => change({ status: e.target.value as Filter })}
            >
              {(["all", "review", "mine", ...outcomes] as const).map((s) => (
                <option key={s} value={s}>
                  {labels[s]}
                </option>
              ))}
            </select>
            <select
              aria-label="Branch"
              value={criteria.branch}
              onChange={(e) => change({ branch: e.target.value })}
            >
              <option value="">All branches</option>
              {box.branches.map((b) => (
                <option value={b} key={b}>
                  {b}
                </option>
              ))}
            </select>
            <select
              aria-label="Period"
              value={criteria.period}
              onChange={(e) => change({ period: e.target.value })}
            >
              <option value="all">All time</option>
              <option value="24h">Last day</option>
              <option value="7d">Last week</option>
              <option value="30d">Last 30 days</option>
            </select>
          </div>
        )}
        <div className="between meta">
          <span>
            {criteria.branch || "All branches"} ·{" "}
            {criteria.period === "all" ? "All time" : criteria.period}
          </span>
          {filters || criteria.q ? (
            <button className="plain" onClick={() => change(defaults)}>
              <X />
              Clear
            </button>
          ) : (
            <span>
              {box.rows.length} / {box.total}
            </span>
          )}
        </div>
      </div>
      <div className="list" ref={list} aria-busy={loading}>
        {box.rows.map((r) => (
          <button
            key={r.id}
            className="item"
            aria-current={row?.id === r.id}
            onClick={() => open(r.id)}
          >
            <div className="between">
              <code>{r.key}</code>
              <Tag status={r.status} />
            </div>
            <strong>{heading(r)}</strong>
            <div className="item-foot">
              <span>{r.branch}</span>
              <i />
              <Clock3 />
              <time dateTime={r.submitted}>{stamp(r.submitted)}</time>
              {r.owner && <UserRound aria-label={"Assigned to " + r.owner} />}
            </div>
          </button>
        ))}
        {!box.rows.length && !loading && (
          <div className="empty">
            <SearchX />
            {criteria.q || filters || !box.personal ? (
              <>
                <h3>No matching enquiries</h3>
                <p>Try another branch, time range or keyword.</p>
                <button onClick={() => change(defaults)}>Clear filters</button>
              </>
            ) : box.folders.all ? (
              <>
                <h3>
                  {criteria.status === "mine"
                    ? "Nothing assigned to you"
                    : "No enquiries need review"}
                </h3>
                <p>
                  {box.folders.review} need review across {box.folders.all}{" "}
                  workspace enquiries.
                </p>
                <button onClick={() => change(defaults)}>
                  View all enquiries
                </button>
              </>
            ) : (
              <>
                <h3>Bring in your first request</h3>
                <p>
                  Add a ticket or invoice in Fielddesk, then sync it to see the
                  expected result here.
                </p>
                <button onClick={() => desk.go("fielddesk")}>
                  Open Fielddesk
                </button>
              </>
            )}
          </div>
        )}
        {box.next && (
          <button
            className="more"
            disabled={loading}
            onClick={() => load("append")}
          >
            <ArrowDown />
            Load more
          </button>
        )}
      </div>
    </section>
  );
}
