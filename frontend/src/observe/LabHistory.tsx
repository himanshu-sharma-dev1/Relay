import RecordSplit from "../workbench/RecordSplit";
import { useState } from "react";
import { stamp } from "../api";
import { useData, type PageProps } from "../operations/shared";
import type { Result } from "../assistant/useInvestigation";
import type { Ledger } from "./metrics";

export function LabHistory({
  desk,
  items,
}: PageProps & { items: Ledger["investigations"] }) {
  const [selection, set] = useState<number | undefined>(
    () => Number(desk.entry?.match(/^lab-(\d+)$/)?.[1]) || undefined,
  );
  const active = selection ?? items[0]?.id;
  if (!items.length)
    return (
      <div className="wb-card wb-empty">
        <h3>Investigate a build or a handoff</h3>
        <p>
          Run a guided or Gemini-assisted investigation to see each tool and its
          result here.
        </p>
        <button onClick={() => desk.go("assistant")}>Open Agent lab</button>
      </div>
    );
  return (
    <RecordSplit label="investigations" active={desk.entry}>
      <aside className="wb-card wb-list">
        {items.map((item) => (
          <button
            key={item.id}
            aria-pressed={active === item.id}
            onClick={() => {
              set(item.id);
              desk.remember("lab-" + item.id);
            }}
          >
            <span>
              <b>{item.title}</b>
              <small>
                #{item.id} · {item.mode} · {item.tools} tools
              </small>
              <small>{stamp(item.created)}</small>
            </span>
          </button>
        ))}
      </aside>
      {active && <Investigation desk={desk} key={active} id={active} />}
    </RecordSplit>
  );
}
function Investigation({ desk, id }: PageProps & { id: number }) {
  const { data: r, error } = useData<Result>("assistant?run=" + id, desk);
  if (!r)
    return error ? <div role="alert">{error}</div> : <p>Reading tool calls…</p>;
  return (
    <section className="wb-stack wb-card">
      <div className="wb-row">
        <h3>{r.title}</h3>
        <code>
          {r.mode} · {r.ms} ms
        </code>
      </div>
      <p>
        {r.runtime} · {r.model || "Guided"} · {r.tokens} reported tokens
      </p>
      {r.question && <b>{r.question}</b>}
      {r.fallback && <p role="alert">{r.fallback}</p>}
      {r.trace.map((t, i) => (
        <article key={i} className="wb-indent">
          <div className="wb-row">
            <b>
              {i + 1}. {t.title}
            </b>
            <code>
              {t.tool} · {t.ms} ms
            </code>
          </div>
          <p>{t.text}</p>
          <div className="wb-row start">
            {t.metrics.map((v, j) => (
              <small key={j}>
                {v.label} <b>{v.value}</b>
              </small>
            ))}
          </div>
          {!!t.links.length && (
            <details>
              <summary>Source evidence · {t.links.length}</summary>
              {t.links.map((l, k) => (
                <p key={k}>
                  {l.key} · {l.detail}
                </p>
              ))}
            </details>
          )}
        </article>
      ))}
      <p>{r.guidance}</p>
      <button onClick={() => desk.go("assistant")}>New investigation</button>
    </section>
  );
}
