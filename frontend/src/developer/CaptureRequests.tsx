import { useState } from "react";
import { ArrowRight, X, ListChecks } from "lucide-react";
import type { PageProps } from "../operations/shared";
import type { Invocation } from "./data";
import { apps } from "../examples/contract";
import { label } from "./outcomes";

export default function CaptureRequests({
  desk,
  items,
  onClose,
}: PageProps & { items: Invocation[]; onClose: () => void }) {
  const [chosen, set] = useState(
    () => new Set(items.slice(0, 20).map((row) => row.delivery!)),
  );
  const selected = items
    .filter((row) => chosen.has(row.delivery!))
    .map((row) => row.delivery!);
  return (
    <section className="wb-card wb-stack req-capture">
      <header className="wb-row">
        <h3>
          <ListChecks />
          Build a test set
        </h3>
        <button onClick={onClose} aria-label="Close test set">
          <X />
        </button>
      </header>
      <p>
        Choose up to 20 {apps[items[0].destination!.kind].short} returns from
        these results. Relay suggests labels using the original source and app
        rules. You can edit them before saving.
      </p>
      <div className="wb-row">
        <small>
          {selected.length} of {items.length} selected
        </small>
        <button
          onClick={() =>
            set(
              selected.length
                ? new Set()
                : new Set(items.slice(0, 20).map((row) => row.delivery!)),
            )
          }
        >
          {selected.length
            ? "Clear selection"
            : items.length > 20
              ? "Select first 20"
              : "Select all"}
        </button>
      </div>
      <div className="req-pick" role="group" aria-label="Select returns">
        {items.map((row) => {
          const id = row.delivery!;
          const dest = row.destination!;
          return (
            <label className="wb-check" key={id}>
              <input
                type="checkbox"
                checked={chosen.has(id)}
                disabled={selected.length === 20 && !chosen.has(id)}
                onChange={(e) => {
                  const next = new Set(chosen);
                  if (e.target.checked) next.add(id);
                  else next.delete(id);
                  set(next);
                }}
              />
              <span>
                <b>
                  {dest.source} · v{dest.version}
                </b>
                <small>
                  {label(row)} · trace #{row.run}
                </small>
              </span>
            </label>
          );
        })}
      </div>
      <div className="wb-row">
        <small>No model calls or app changes</small>
        <button
          className="primary"
          disabled={!selected.length}
          onClick={() => desk.jump("datasets", "returns-" + selected.join(","))}
        >
          Review {selected.length} {selected.length === 1 ? "case" : "cases"}
          <ArrowRight />
        </button>
      </div>
    </section>
  );
}
