import { useRef, useEffect } from "react";
import {
  ChevronLeft,
  ArrowRight,
  X,
  Waypoints,
  PlayCircle,
  BookOpen,
  PanelsTopLeft,
  PlugZap,
} from "lucide-react";
import type { PageProps } from "../operations/shared";
import { titleFor, walks, type WalkTargets, type Walk } from "./walks";
import "./walkthrough.css";

const icons = [Waypoints, BookOpen, PlugZap, PanelsTopLeft];
export function WalkPicker({ desk, data }: PageProps & { data: WalkTargets }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (desk.entry === "tour") dialog.current?.showModal();
  }, [desk.entry]);
  return (
    <>
      <button onClick={() => dialog.current?.showModal()}>
        <PlayCircle />
        Take a tour
      </button>
      <dialog
        className="walk-picker"
        aria-label="Workspace tours"
        ref={dialog}
        onClose={() => {
          if (desk.entry === "tour") desk.go("home");
        }}
      >
        <header className="between">
          <h2>Choose a walkthrough</h2>
          <button
            className="plain"
            aria-label="Close walkthroughs"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </header>
        <p>
          Explore your own workspace. Moving between steps only opens screens.
          You decide when to run a model or change a record.
        </p>
        <div className="walk-routes">
          {walks(data).map(({ title, steps, subtitle }, i) => {
            const Icon = icons[i];
            return (
              <button
                key={title}
                aria-label={title}
                onClick={() => {
                  dialog.current?.close();
                  desk.follow({ steps, index: 0, title });
                }}
              >
                <Icon />
                <span>
                  <strong>{title}</strong>
                  <small>{subtitle}</small>
                </span>
                <code>{steps.length} steps</code>
                <ArrowRight />
              </button>
            );
          })}
        </div>
      </dialog>
    </>
  );
}

export function WalkBar({ desk, walk }: PageProps & { walk: Walk }) {
  const { index, steps, title } = walk;
  const current = steps[index],
    last = index === steps.length - 1;
  const go = (n: number) => desk.follow({ ...walk, index: n });
  return (
    <section className="walk-bar" aria-label="Walkthrough controls">
      <div className="walk-head">
        <small>
          <span>{title}</span>{" "}
          <b>
            {index + 1} / {steps.length}
          </b>
        </small>
        <select
          aria-label="Go to step"
          value={index}
          onChange={(e) => go(Number(e.target.value))}
        >
          {steps.map((s, i) => (
            <option key={i} value={i}>
              {i + 1}. {titleFor(s)}
            </option>
          ))}
        </select>
      </div>
      <p aria-live="polite">{current.hint}</p>
      <div className="walk-controls">
        <button
          disabled={!index}
          aria-label="Previous step"
          onClick={() => go(index - 1)}
        >
          <ChevronLeft />
        </button>
        <button
          className="primary"
          onClick={() => (last ? desk.stopWalk() : go(index + 1))}
        >
          {last ? "Finish tour" : "Next step"}
          <ArrowRight />
        </button>
        <button aria-label="End tour" className="plain" onClick={desk.stopWalk}>
          <X />
        </button>
      </div>
      <i style={{ width: ((index + 1) * 100) / steps.length + "%" }} />
    </section>
  );
}
