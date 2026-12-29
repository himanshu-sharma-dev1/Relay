import { useEffect, useState } from "react";
import { ArrowLeft, Pencil, History, ArrowRight } from "lucide-react";
import { apps, describe, status, type Item, type State } from "./contract";
import { Outcome, Timeline, type Action } from "./Outcome";
import BuildEvidence from "./BuildEvidence";
import Evidence from "./Evidence";
import Routing from "./Routing";

export function Composer({
  app,
  act,
  item,
  busy,
  close,
}: {
  app: State;
  act: Action;
  item?: Item;
  busy: string;
  close: () => void;
}) {
  const info = apps[app.kind],
    [text, write] = useState(item?.text ?? "");
  return (
    <form
      className="ex-composer"
      onSubmit={(e) => {
        e.preventDefault();
        act(item ? "save" : "create", { text });
      }}
    >
      <label>
        {info.source}
        <textarea
          autoFocus
          maxLength={6000}
          rows={app.kind === "support" ? 6 : 8}
          value={text}
          onChange={(e) => write(e.target.value)}
          required
          placeholder={
            app.kind === "invoice"
              ? "Enter the invoice ID, currency, subtotal, tax and printed total, one field per line."
              : "My parcel PKG-104 arrived damaged. What should I send?"
          }
        />
      </label>
      {app.kind === "invoice" && !item && (
        <button
          type="button"
          onClick={() =>
            write(
              "Invoice DEMO-221\nCurrency USD\nSubtotal 122.00\nTax 10.00\nTotal 132.00",
            )
          }
        >
          Use example invoice
        </button>
      )}
      <small>
        {item
          ? "This saves a new version. Old drafts and decisions stay in history."
          : "Use fictional details. Saving does not call Relay."}
      </small>
      <div className="ex-buttons">
        <button
          className="ex-primary"
          disabled={!!busy || !text.trim() || text === item?.text}
        >
          {item ? "Save revision" : "Create " + info.type}
          <ArrowRight />
        </button>
        <button type="button" disabled={!!busy} onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
export default function Detail({
  app,
  item,
  busy,
  act,
  back,
}: {
  app: State;
  item: Item;
  busy: string;
  act: Action;
  back: () => void;
}) {
  const [edit, editing] = useState(false),
    [result, showResult] = useState(!!item.result);
  const info = apps[app.kind],
    r = item.result,
    s = status(item);
  useEffect(() => {
    if (r) showResult(true);
  }, [r?.run_id]);
  const stage = !r ? 0 : !r.passed ? 1 : item.receipt ? 3 : 2;
  return (
    <>
      <button className="ex-mobile" onClick={back} disabled={!!busy}>
        <ArrowLeft />
        All {info.type}s
      </button>
      <div className="ex-case-head">
        <div>
          <code>
            {item.id} · v{item.version}
          </code>
          <h2>{item.title}</h2>
        </div>
        <em data-state={s}>{describe(item)}</em>
      </div>
      <ol className="ex-process" aria-label="Record progress">
        {["Source", "Checks", "Review", "Receipt"].map((step, i) => (
          <li
            key={step}
            aria-current={stage === i ? "step" : undefined}
            data-hold={
              i === stage &&
              [
                "held",
                "conflict",
                "rejected",
                "unknown",
                "stale",
                "expired",
              ].includes(s || "")
            }
            data-done={i < stage || s === "verified"}
          >
            <span /> {step}
          </li>
        ))}
      </ol>
      <div className="ex-mobile-switch">
        <button aria-pressed={!result} onClick={() => showResult(false)}>
          Source
        </button>
        <button
          aria-pressed={result}
          disabled={edit}
          onClick={() => showResult(true)}
        >
          {r ? "Result" : "Run checks"}
        </button>
      </div>
      <div className="ex-pair" data-result={result}>
        <section className="ex-card">
          <div className="ex-row">
            <h3>{info.source}</h3>
            {app.kind !== "devops" && !edit && (
              <button
                className="ex-subtle"
                disabled={!!busy}
                onClick={() => {
                  editing(true);
                  showResult(false);
                }}
              >
                <Pencil />
                Revise
              </button>
            )}
          </div>
          {app.kind === "devops" ? (
            <BuildEvidence item={item} items={app.items} />
          ) : edit ? (
            <Composer
              {...{ app, item, busy, act }}
              close={() => editing(false)}
            />
          ) : (
            <>
              <div className={"ex-paper " + app.kind}>{item.text}</div>
              {app.kind === "invoice" && (
                <small>
                  Text input · amounts stored as integer minor units. No payment
                  action.
                </small>
              )}
              {app.kind === "support" && (
                <>
                  <small>
                    Drafts stay in the outbox. No customer messages.
                  </small>
                  <Routing {...{ app, item, busy, act }} />
                </>
              )}
              {!r && (
                <button
                  className="ex-mobile ex-primary"
                  onClick={() => showResult(true)}
                >
                  Continue to checks <ArrowRight />
                </button>
              )}
            </>
          )}
        </section>
        {edit ? (
          <section className="ex-card">
            <h3>Current revision</h3>
            <div className="ex-paper">{item.text}</div>
            <small>
              v{item.version} · {describe(item)}
            </small>
          </section>
        ) : (
          <Outcome {...{ app, item, busy, act }} />
        )}
      </div>
      <section className="ex-card">
        <h3>
          <History />
          Activity · v{item.version}
        </h3>
        <Timeline app={app} item={item} />
        {item.past
          .slice()
          .reverse()
          .map((previous) => (
            <details key={previous.version}>
              <summary>
                v{previous.version} · {describe(previous)} · archived
              </summary>
              <div className="ex-paper">{previous.text}</div>
              {previous.result && (
                <Evidence kind={app.kind} {...previous.result} />
              )}
              <Timeline app={app} item={previous} />
            </details>
          ))}
      </section>
    </>
  );
}
