import { useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  LifeBuoy,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { api, stamp } from "./api";
import type { Desk } from "./useInbox";
import { relay } from "./examples/contract";
import "./connection-checks.css";

const status = {
  reachable: ["Reachable", "green"],
  unavailable: ["Unavailable", "amber"],
  missing: ["Setup needed", "amber"],
  review: ["Review needed", "amber"],
  denied: ["Access denied", "red"],
  limited: ["Rate limited", "amber"],
  disabled: ["Disabled", "muted"],
  scripted: ["Example", "purple"],
} as const;
const services = {
  gemini: "Gemini model",
  github: "GitHub Actions",
  mcp: "MCP parcel tool",
  lab: "n8n + CRM",
};
type Kind = keyof typeof services;
type Reading = {
  service: Kind;
  state: keyof typeof status;
  message: string;
  checked: string;
  ms: number;
};
const all = Object.keys(services) as Kind[];
export default function ConnectionChecks({ desk }: { desk: Desk }) {
  const [readings, write] = useState<Partial<Record<Kind, Reading | null>>>({});
  const [visible, toggle] = useState(false);
  const [active, mark] = useState<Kind[]>([]);
  const checked = all.filter((id) => readings[id] !== undefined);
  const practice = desk.box?.examples;
  async function probe(ids: Kind[]) {
    if (active.length) return;
    toggle(true);
    mark(ids);
    await Promise.all(
      ids.map(async (id) => {
        let reading = null;
        try {
          const result = await api<Reading>("connection-checks", {
            op: "check",
            service: id,
          });
          if (result.service === id && Object.hasOwn(status, result.state))
            reading = result;
        } catch {
          // The browser may lose its pairing or connection. Never retain an old green badge after a failed request.
        }
        write((previous) => ({ ...previous, [id]: reading }));
        mark((previous) => previous.filter((x) => x !== id));
      }),
    );
  }
  function open(id: Kind) {
    if (id === "github") desk.go("builds");
    if (id === "mcp") desk.jump("agents", "tools");
    if (id === "gemini") desk.go("assistant");
    if (id === "lab") desk.jump("flows", "work");
  }
  return (
    <section className="conn-check" aria-label="Service checks">
      <header>
        <div>
          <h3>
            <Activity />
            Connection checks
          </h3>
          <p>
            {practice
              ? "Check the local MCP server and dispatch lab. Gemini and GitHub use recorded examples."
              : "Read the Gemini model listing, monitored GitHub repository and local service status. No prompts or workflows run."}
          </p>
        </div>
        <div>
          {!!checked.length && (
            <button onClick={() => toggle(!visible)} aria-expanded={visible}>
              {visible ? <ChevronUp /> : <ChevronDown />}
              {visible ? "Hide" : "Show"} results
            </button>
          )}
          <button disabled={active.length > 0} onClick={() => probe(all)}>
            {active.length ? <LoaderCircle className="spin" /> : <RefreshCw />}
            {active.length ? "Checking…" : "Check connections"}
          </button>
        </div>
      </header>
      {visible && (
        <div className="conn-checks" aria-live="polite">
          {all.map((id) => {
            const item = readings[id];
            const busy = active.includes(id);
            const [caption, tone] = busy
              ? ["Checking", "muted"]
              : item
                ? status[item.state]
                : ["Unknown", "amber"];
            return (
              <article key={id} data-service={id}>
                <div>
                  <b>{services[id]}</b>
                  <span style={{ color: "var(--" + tone + ")" }}>
                    {busy ? (
                      <LoaderCircle className="spin" />
                    ) : item?.state === "reachable" ? (
                      <Check />
                    ) : (
                      <LifeBuoy />
                    )}
                    {caption}
                  </span>
                </div>
                <div>
                  <p>
                    {busy
                      ? "Checking the current connection…"
                      : (item?.message ??
                        "Relay could not complete the check. Check your sign-in and try again.")}
                  </p>
                  {!busy && item && (
                    <small>
                      {stamp(item.checked)} · {item.ms} ms
                    </small>
                  )}
                </div>
                <div>
                  <button
                    aria-label={"Recheck " + services[id]}
                    title={"Recheck " + services[id]}
                    disabled={!!active.length}
                    onClick={() => probe([id])}
                  >
                    <RefreshCw />
                  </button>
                  {id === "lab" && item?.state === "disabled" ? (
                    <a
                      href={relay(1655, "home")}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Practice
                      <ArrowUpRight />
                    </a>
                  ) : (
                    <button onClick={() => open(id)}>
                      {
                        {
                          gemini: "Agent lab",
                          github: "Build monitor",
                          mcp: "Tool settings",
                          lab: "Workflows",
                        }[id]
                      }
                      <ArrowUpRight />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
