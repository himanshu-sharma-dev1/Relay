import { useState } from "react";
import {
  ArrowUpRight,
  Calculator,
  ChevronDown,
  ReceiptText,
} from "lucide-react";
import type { PageProps } from "../operations/shared";
import { price } from "../projects/types";
import { kinds } from "../workbench/shared";
import { summary, type Ledger, type Reviewed } from "./metrics";
import "./costs.css";

const buckets = [
  ["Verified", "green"],
  ["Open", "blue"],
  ["Held", "amber"],
  ["Unconfirmed", "red"],
] as const;
type Bucket = (typeof buckets)[number][0];
function group(state: string): Bucket {
  if (state === "verified") return "Verified";
  if (state === "held" || state === "rejected") return "Held";
  if (state === "review" || state === "approved") return "Open";
  return "Unconfirmed";
}
const money = (value: number) => "$" + value.toFixed(7);
type Props = PageProps & { rows: Reviewed[]; links: Ledger["links"] };

export default function OutcomeCosts({ desk, rows, links }: Props) {
  const [channel, select] = useState("");
  const [bucket, filter] = useState<Bucket | "">("");
  const [inspect, expand] = useState(false);
  const [volume, setVolume] = useState("1000");
  const [budget, setBudget] = useState("10");
  const tracked = rows.flatMap((run) => {
    const link = links[run.id];
    const target = link?.destination;
    return target ? [{ run, link, target, bucket: group(target.state) }] : [];
  });
  const options = new Map(
    tracked.map(({ target }) => [
      target.channel,
      target.name + " · " + target.environment,
    ]),
  );
  const sample = tracked.filter(
    ({ target }) => !channel || channel === target.channel,
  );
  const count = (k: Bucket) => sample.filter((a) => a.bucket === k).length;
  const verified = count("Verified");
  const shown = sample.filter((a) => !bucket || a.bucket === bucket);
  const totals = summary(sample.map(({ run }) => run));
  const missing = sample.length - totals.priced;
  const ready = sample.length > 0 && !missing;
  const simulated = sample.some(({ run }) => run.simulated);
  const validVolume = /^\d{1,8}$/.test(volume) && +volume > 0;
  const validBudget = /^\d{1,8}(\.\d{1,4})?$/.test(budget);
  const estimate =
    ready && validVolume ? (totals.cost * +volume) / sample.length : null;
  const balance = estimate != null && validBudget ? +budget - estimate : null;
  return (
    <section
      className="ob-outcomes wb-card wb-stack"
      aria-label="Verified outcome cost"
    >
      <div className="wb-row">
        <h3>
          <ReceiptText /> Cost per verified return
        </h3>
        <select
          aria-label="Return destination"
          value={channel}
          onChange={(e) => {
            select(e.target.value);
            filter("");
          }}
        >
          <option value="">All destinations</option>
          {channel && !options.has(channel) && (
            <option value={channel}>Outside current filters</option>
          )}
          {[...options].map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {!sample.length ? (
        <div className="wb-row">
          <p>
            {channel
              ? "No returns from this destination match the trace filters."
              : "Select runs with a Fielddesk draft or a connected app return. A model response alone has no receipt."}
          </p>
          {channel ? (
            <button
              onClick={() => {
                select("");
                filter("");
              }}
            >
              All destinations
            </button>
          ) : (
            <button onClick={() => desk.go("fielddesk")}>
              Open Fielddesk <ArrowUpRight />
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="ob-cost-grid">
            <section className="wb-stack">
              <div className="ob-equation">
                <strong>
                  {ready && verified ? money(totals.cost / verified) : "—"}
                </strong>
                <span>
                  {simulated ? "Illustrative" : "Estimated"} USD per verified
                  return
                </span>
              </div>
              <small>
                {ready ? money(totals.cost) : missing + " unpriced"} across{" "}
                {sample.length} attempts · {verified} verified
              </small>
              <div className="ob-rail-meter" aria-hidden="true">
                {buckets.map(([key, color]) =>
                  count(key) ? (
                    <i
                      key={key}
                      style={{
                        flex: count(key),
                        background: "var(--" + color + ")",
                      }}
                    />
                  ) : null,
                )}
              </div>
              <div className="ob-cost-legend" aria-label="Inspect outcomes">
                {buckets.map(([key, color]) => (
                  <button
                    key={key}
                    disabled={!count(key)}
                    aria-pressed={bucket === key && inspect}
                    onClick={() => {
                      filter(bucket === key && inspect ? "" : key);
                      expand(true);
                    }}
                  >
                    <i style={{ background: "var(--" + color + ")" }} />
                    {key} <b>{count(key)}</b>
                  </button>
                ))}
              </div>
              <p>
                {missing
                  ? "Some model stages lack a price. The average and forecast stay unavailable."
                  : !verified
                    ? "No exact receipt yet. The average needs at least one verified result."
                    : "Includes held and open attempts. Only exact receipts count as verified."}
              </p>
            </section>
            <section className="ob-forecast wb-stack">
              <h4>
                <Calculator /> Monthly scenario
              </h4>
              <div className="ob-cost-inputs">
                <label>
                  Attempts
                  <input
                    inputMode="numeric"
                    maxLength={8}
                    value={volume}
                    aria-invalid={!validVolume}
                    onChange={(e) => setVolume(e.target.value)}
                  />
                </label>
                <label>
                  Budget (USD)
                  <input
                    inputMode="decimal"
                    maxLength={13}
                    value={budget}
                    aria-invalid={!validBudget}
                    onChange={(e) => setBudget(e.target.value)}
                  />
                </label>
              </div>
              <output aria-live="polite">
                {estimate == null ? (
                  <strong>
                    {validVolume
                      ? "Missing prices"
                      : "Enter a positive whole number"}
                  </strong>
                ) : (
                  <strong>{money(estimate)} projected</strong>
                )}
                {!validBudget ? (
                  <small>
                    Enter a nonnegative budget with up to four decimals.
                  </small>
                ) : (
                  balance != null && (
                    <small data-over={balance < 0}>
                      {money(Math.abs(balance))}{" "}
                      {balance < 0 ? "over" : "under"} budget
                    </small>
                  )
                )}
              </output>
              <small>
                Assumes this mix of attempts. No calls or limit changes.
              </small>
            </section>
          </div>
          <div className="wb-row ob-cost-foot">
            <small>
              {rows.length - tracked.length} runs without a return path excluded
              · app status at last check · Fielddesk read on refresh
            </small>
            <button
              aria-expanded={inspect}
              onClick={() => {
                expand(!inspect);
                filter("");
              }}
            >
              {inspect ? "Hide attempts" : "Inspect attempts"} <ChevronDown />
            </button>
          </div>
          {inspect && (
            <div className="wb-stack">
              <div className="wb-row">
                <b>
                  {bucket || "All attempts"} · {shown.length}
                </b>
                {bucket && (
                  <button onClick={() => filter("")}>Show all attempts</button>
                )}
              </div>
              <div className="ob-attempts">
                {shown.map(({ run, link, target }) => (
                  <div key={run.id}>
                    <button onClick={() => desk.jump("traces", run.id)}>
                      Trace #{run.id} <ArrowUpRight />
                    </button>
                    <span>
                      {target.name}
                      <small>
                        {kinds[run.project]} · {target.state}
                      </small>
                    </span>
                    <code>{price(run)}</code>
                    {link.delivery ? (
                      <button
                        onClick={() =>
                          desk.jump("approvals", "return-" + link.delivery)
                        }
                      >
                        Return #{link.delivery}
                      </button>
                    ) : link.request ? (
                      <button
                        onClick={() => desk.jump("fielddesk", link.request!)}
                      >
                        Fielddesk
                      </button>
                    ) : (
                      <small>Source unavailable</small>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
