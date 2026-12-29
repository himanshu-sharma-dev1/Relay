import { useState } from "react";
import { Coins, Timer, Layers3, ShieldCheck, AudioLines } from "lucide-react";
import type { Run } from "../projects/types";
import { kinds, Tabs } from "../workbench/shared";
import { summary, groups, duration, runName, type Budget } from "./metrics";
export function Summary({ rows, budget }: { rows: Run[]; budget: Budget }) {
  const s = summary(rows);
  return (
    <div className="ob-band">
      {(
        [
          [Layers3, "Runs", rows.length, s.calls + " model stages"],
          [
            ShieldCheck,
            "Passed",
            rows.length
              ? Math.round((100 * s.passed) / rows.length) + "%"
              : "—",
            s.passed + " passed · " + (rows.length - s.passed) + " held",
          ],
          [
            Timer,
            "p95 latency",
            s.p95 == null ? "—" : duration(s.p95),
            "End to end",
          ],
          [
            Coins,
            rows.some((row) => row.simulated) ? "Example cost" : "Est. spend",
            s.priced ? "$" + s.cost.toFixed(6) : "—",
            s.priced + " of " + rows.length + " priced",
          ],
          [
            AudioLines,
            "Daily calls",
            budget.used + " / " + budget.limit,
            rows.some((row) => row.simulated)
              ? "Scripted tasks"
              : "All Gemini tasks",
          ],
        ] as const
      ).map(([Icon, label, value, caption]) => (
        <div key={label}>
          <small>
            <Icon />
            {label}
          </small>
          <b>{value}</b>
          <small>{caption}</small>
        </div>
      ))}
    </div>
  );
}
const cuts = ["Agent", "Task", "Model", "Day"] as const;
export function Analytics({ rows, budget }: { rows: Run[]; budget: Budget }) {
  const [cut, set] = useState<(typeof cuts)[number]>("Agent");
  const s = summary(rows);
  const rank = groups(
    rows,
    {
      Agent: runName,
      Task: (r: Run) => kinds[r.project],
      Model: (r: Run) => r.model,
      Day: (r: Run) => r.created.slice(0, 10),
    }[cut],
  );
  const divide = s.incoming + s.outgoing || 1;
  return (
    <div className="wb-stack">
      <div className="wb-two">
        <section className="wb-stack wb-card">
          <div className="wb-row">
            <h3>Token mix</h3>
            <small>
              {s.attempts} / {s.calls} stages reporting
            </small>
          </div>
          <div className="ob-meter">
            <i style={{ width: (100 * s.incoming) / divide + "%" }} />
            <i style={{ width: (100 * s.outgoing) / divide + "%" }} />
          </div>
          <div className="wb-row">
            <strong>
              {s.attempts ? s.incoming.toLocaleString() : "—"} input
            </strong>
            <strong>
              {s.attempts ? s.outgoing.toLocaleString() : "—"} output
            </strong>
          </div>
          <p>
            Includes the judge when token counts are available. A missing count
            stays unknown.
          </p>
        </section>
        <section className="wb-card wb-stack">
          <div className="wb-row">
            <h3>
              {rows.some((row) => row.simulated)
                ? "Practice call limit"
                : "Daily Gemini limit"}
            </h3>
            <code>{budget.day}</code>
          </div>
          <div className="ob-meter">
            <i
              style={{
                width:
                  Math.min(
                    100,
                    (100 * budget.used) / Math.max(1, budget.limit),
                  ) + "%",
              }}
            />
          </div>
          <div className="wb-row">
            <b>{budget.used} reserved calls</b>
            <strong>{Math.max(0, budget.limit - budget.used)} left</strong>
          </div>
          <p>
            Relay counts attempts across all tasks, including failures. This is
            your local cap. Your provider quota can differ.
          </p>
        </section>
      </div>
      <section className="wb-card wb-stack">
        <div className="wb-row">
          <h3>Spend breakdown</h3>
          <Tabs tabs={cuts} value={cut} onChange={set} />
        </div>
        {rank.map((g) => (
          <article className="ob-spend" key={g.key}>
            <div>
              <strong>{g.key}</strong>
              <small>
                {g.count} runs · {g.priced} priced
              </small>
            </div>
            <div className="ob-meter">
              <i
                style={{ width: (s.cost ? (100 * g.cost) / s.cost : 0) + "%" }}
              />
            </div>
            <div>
              <strong>{g.priced ? "$" + g.cost.toFixed(7) : "—"}</strong>
              <small>
                {g.attempts
                  ? (g.incoming + g.outgoing).toLocaleString() + " tokens"
                  : "No usage"}
              </small>
            </div>
            <div>
              <strong>{g.passed} passed</strong>
              <small>
                {g.judged
                  ? "Judge " + g.average?.toFixed(1) + " / 5"
                  : "No evaluation"}
              </small>
            </div>
            <div>
              <strong>{duration(g.p95)}</strong>
              <small>p95</small>
            </div>
          </article>
        ))}
        <p>
          Standard text rates for supported models. Only fully priced runs
          contribute to spend. Token counts include all known stages. Credits,
          discounts and separate Agent lab investigations are excluded.
        </p>
      </section>
    </div>
  );
}
