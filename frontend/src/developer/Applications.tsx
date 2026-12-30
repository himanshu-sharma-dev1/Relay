import { useState } from "react";
import { Boxes, CircleCheck, CircleDashed, Radio } from "lucide-react";
import StarterKit from "./StarterKit";
import { stamp } from "../api";
import type { PageProps } from "../operations/shared";
import type { Application, Access } from "./data";

type Props = PageProps & {
  apps: Application[];
  current: number;
  outcomes: () => void;
  setCurrent: (n: number) => void;
  clients: Access[];
  busy: boolean;
  save: <T>(body: object) => Promise<T | undefined>;
};

export default function Applications({
  desk,
  apps,
  current,
  outcomes,
  setCurrent,
  clients,
  busy,
  save,
}: Props) {
  const [name, type] = useState(""),
    [env, choose] = useState("development"),
    [adding, toggle] = useState(false);
  const [kit, reveal] = useState(false);
  const selected = apps.find((a) => a.id === current);
  const here = clients.filter((x) => x.application === current);
  const steps = selected
    ? [
        ["Key issued", selected.issued],
        ...(here.some((g) => g.kind === "check")
          ? [["Data check", selected.first_check]]
          : []),
        ["Status checked", selected.checked],
        ["First request", selected.first_request],
        ["Trace received", selected.first_trace],
        ["Receipt read", selected.first_read],
      ]
    : [];
  return (
    <section className="wb-card wb-stack">
      <div className="wb-row">
        <h3>
          <Boxes />
          Applications
        </h3>
        <div className="wb-row start">
          <button onClick={outcomes}>App outcomes</button>
          <button
            onClick={() =>
              desk.jump("traces", selected ? "app-" + selected.id : "live")
            }
          >
            <Radio /> Watch app traces
          </button>
        </div>
      </div>
      <div className="wb-row start">
        {!!apps.length && (
          <label>
            Application and environment
            <select
              value={current}
              onChange={(e) => setCurrent(+e.target.value)}
            >
              <option value={0}>All applications</option>
              {apps.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.environment}
                </option>
              ))}
            </select>
          </label>
        )}
        {!adding && (
          <button onClick={() => toggle(true)}>Register application</button>
        )}
        {!adding && (
          <button aria-expanded={kit} onClick={() => reveal(!kit)}>
            {kit ? "Close starter kit" : "Get starter kit"}
          </button>
        )}
      </div>
      {adding ? (
        <div className="wb-row start">
          <label>
            Application name
            <input
              value={name}
              onChange={(e) => type(e.target.value)}
              maxLength={70}
              placeholder="Parcel service"
            />
          </label>
          <label>
            Environment
            <select value={env} onChange={(e) => choose(e.target.value)}>
              {["development", "test", "staging", "production"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <button
            className="primary"
            disabled={!name.trim() || busy}
            onClick={async () => {
              const result = await save<{ id: number }>({
                op: "application",
                name,
                environment: env,
              });
              if (result) {
                setCurrent(result.id);
                type("");
                toggle(false);
              }
            }}
          >
            Save application
          </button>
          <button onClick={() => toggle(false)}>Cancel</button>
        </div>
      ) : null}
      {kit &&
        !adding &&
        (selected ? (
          <StarterKit
            key={selected.id}
            app={selected}
            clients={here}
            practice={!!desk.box?.examples}
          />
        ) : (
          <p className="wb-notice">
            Choose or register an application to get its Python or Node.js
            starter kit. Try a trace before connecting an agent.
          </p>
        ))}
      {selected ? (
        <>
          <div className="app-progress">
            {steps.map(([label, value]) => (
              <div key={label}>
                {value ? <CircleCheck className="pj-ok" /> : <CircleDashed />}
                <b>{label}</b>
                <small>{value ? stamp(value) : "Pending"}</small>
              </div>
            ))}
          </div>
          <small>
            App #{selected.id} · {here.filter((g) => g.enabled).length} active
            keys. Each key has one permission. A receipt read confirms retrieval
            only.
          </small>
          <button
            onClick={() => desk.jump("developer", "checks-" + selected.id)}
          >
            Compare data in {selected.name}
          </button>
        </>
      ) : (
        <small>
          Group your keys by service and environment. Older keys stay unassigned
          until you link them to an app.
        </small>
      )}
    </section>
  );
}
