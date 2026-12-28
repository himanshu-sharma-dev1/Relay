import { useState, useEffect, useRef } from "react";
import {
  ArrowUpRight,
  Clock3,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  X,
  Workflow,
  Radio,
  SlidersHorizontal,
  Network,
  Flame,
  Activity,
  Layers3,
  Zap,
  ScanSearch,
  ArrowRight,
  LoaderCircle,
  BellRing,
} from "lucide-react";
import { clock, heading, type Criteria } from "../api";
import { type PageProps, openCase, mutable } from "../operations/shared";
import { Tag } from "../Identity";
import Sync from "../fielddesk/Sync";
import { usePulse } from "./usePulse";
import {
  type Instrument,
  type Stage,
  type Handoff,
  type Pulse,
  duration,
} from "./model";
import Topology from "./Topology";
import { Instruments, Heatmap, Timings } from "./Charts";
import Trace from "./Trace";
import "./control.css";

function Clock() {
  const [now, set] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => set(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <time>{clock(now.toISOString())}</time>;
}
function Actions({ desk, data }: { data: Pulse } & PageProps) {
  const items = data.items.filter(
    (r) =>
      r.status === "missing" ||
      r.status === "duplicate" ||
      r.status === "mismatch",
  );
  const first = items.find((r) => r.priority === "critical") || items[0];
  return (
    <div className="room-actions">
      <button
        onClick={() =>
          first ? openCase(desk, first.key, first.id) : desk.go("board")
        }
      >
        <BellRing />
        <span>
          <b>{first ? "Inspect " + first.key : "Review the board"}</b>
          <small>{first ? heading(first) : "Priorities and deadlines"}</small>
        </span>
        <ArrowUpRight />
      </button>
      <button onClick={() => desk.go("overview")}>
        <ScanSearch />
        <span>
          <b>Trace silent failures</b>
          <small>
            {desk.box?.connection === "Fielddesk"
              ? "Compare checks and receipts"
              : "Compare workflow and job"}
          </small>
        </span>
        <ArrowUpRight />
      </button>
      <button onClick={() => desk.go("studio")}>
        <Workflow />
        <span>
          <b>Scenario studio</b>
          <small>Test a regression suite</small>
        </span>
        <ArrowUpRight />
      </button>
      <button onClick={() => desk.go("plugins")}>
        <Layers3 />
        <span>
          <b>Plugin library</b>
          <small>Check integration health</small>
        </span>
        <ArrowUpRight />
      </button>
    </div>
  );
}
function InspectorLink({ r, open }: { r: Handoff; open: () => void }) {
  return (
    <div className="route-selection">
      <button className="plain" onClick={open}>
        <code>{r.key}</code>
        <ArrowUpRight />
      </button>
      <Tag status={r.status} />
      <small>
        <Clock3 />
        {duration(r.age)} at check
      </small>
    </div>
  );
}

export default function Room({ desk }: PageProps) {
  const box = desk.box!;
  const sandbox = box.role === "demo" || box.training;
  const {
    data,
    error,
    sync,
    enable,
    inject,
    generating,
    notice,
    say,
    refresh,
  } = usePulse(desk);
  const [selected, select] = useState<number>(),
    [inspect, look] = useState<Stage>(),
    [mode, scene] = useState<Instrument>("map");
  const [playing, play] = useState(
      () => sandbox && !matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    [speed, rate] = useState(1),
    [wide, expand] = useState(false);
  const [count, size] = useState(12),
    [pattern, change] = useState("mixed");
  const modal = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const feed = data?.items ?? [];
  const focus = feed.findIndex((r) => r.id === selected);
  const first =
    selected === undefined && sandbox
      ? feed.findIndex((r) => r.scenario === "no-owner")
      : 0;
  const index = focus < 0 ? Math.max(0, first) : focus;
  const current = feed[index];
  useEffect(() => {
    desk.focusedCase.current = current
      ? { id: current.id, key: current.key }
      : undefined;
    return () => {
      desk.focusedCase.current = undefined;
    };
  }, [current?.id]);
  const drill = (criteria: Partial<Criteria>) => desk.go("inbox", criteria);
  function pick(id: number) {
    play(false);
    look(undefined);
    select(id);
    scene("map");
  }
  function step(sign: number) {
    if (feed.length) pick(feed[(index + sign + feed.length) % feed.length].id);
  }
  function open() {
    if (current) openCase(desk, current.key, current.id);
  }
  function changeScene(next: Instrument) {
    scene(next);
    look(undefined);
    if (next !== "map") play(false);
  }
  useEffect(() => {
    if (!playing || !current || feed.length < 2) return;
    const id = setInterval(() => {
      if (!document.hidden)
        select(feed[(index - 1 + feed.length) % feed.length].id);
    }, 5200 / speed);
    return () => clearInterval(id);
  }, [index, playing, speed, feed.length, current?.id]);
  useEffect(() => {
    const list = log.current?.querySelector(".trace-feed");
    const row = list?.querySelector<HTMLElement>(
      ".trace-link[aria-current=true]",
    );
    if (
      !list ||
      !row ||
      list.matches(":hover") ||
      list.contains(document.activeElement)
    )
      return;
    const diff =
      row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (diff < 0 || diff + row.clientHeight > list.clientHeight)
      list.scrollTop += diff - 110;
  }, [current?.id, inspect]);
  useEffect(() => {
    function close(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        if (inspect) look(undefined);
        else expand(false);
      }
    }
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [inspect]);
  if (!data)
    return (
      <div className="empty">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={refresh}>Retry</button>
          </>
        ) : (
          <>
            <LoaderCircle className="spin" />
            Reading handoffs…
          </>
        )}
      </div>
    );
  const flag = box.snapshotAt
    ? "Snapshot"
    : box.training
      ? "Training"
      : sandbox
        ? "Sandbox"
        : "Live workspace";
  return (
    <div className={"control-room workspace-page" + (wide ? " wall" : "")}>
      <div className="control-bound">
        <header className="room-header between">
          <div className="room-label">
            <h2>Handoff monitor</h2>
            <div className="room-source">
              <span className="scope-marker">{flag}</span>
              <span>{box.workspace}</span>
              <Clock />
            </div>
          </div>
          <div className="room-buttons">
            <button
              aria-pressed={sync}
              className="watch"
              onClick={() => enable(!sync)}
              title="Refresh recent records every 8 seconds"
            >
              <Radio />
              {sync ? "Monitoring" : "Resume monitoring"}
            </button>
            {box.personal && box.connection === "Fielddesk" && (
              <Sync desk={desk} />
            )}
            {sandbox && mutable(desk) ? (
              <button
                className="primary"
                onClick={() => {
                  play(false);
                  modal.current?.showModal();
                }}
              >
                <Zap />
                Inject traffic
              </button>
            ) : (
              <button
                className="primary"
                onClick={() => desk.go("connections")}
              >
                <SlidersHorizontal />
                Connections
              </button>
            )}
          </div>
        </header>
        {error && <p role="alert">{error}</p>}
        {notice && (
          <div role="status" className="notice between">
            {notice}
            <button
              className="plain"
              aria-label="Dismiss traffic message"
              onClick={() => say("")}
            >
              <X />
            </button>
          </div>
        )}
        <Instruments data={data} drill={drill} board={() => desk.go("board")} />
        {current ? (
          <div className="room-panels">
            <section className="room-stage">
              <div className="stage-header between">
                <div className="inline">
                  {(
                    [
                      ["map", "Topology", Network],
                      ["heatmap", "Heatmap", Flame],
                      ["timing", "Timing", Activity],
                    ] as const
                  ).map(([k, label, Icon]) => (
                    <button
                      key={k}
                      aria-pressed={mode === k}
                      onClick={() => changeScene(k)}
                    >
                      <Icon />
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  className="plain"
                  aria-label={wide ? "Exit wall view" : "Wall view"}
                  onClick={() => expand(!wide)}
                >
                  {wide ? <Minimize2 /> : <Maximize2 />}
                </button>
              </div>
              {mode === "map" ? (
                <>
                  <InspectorLink r={current} open={open} />
                  <Topology
                    playing={playing}
                    row={current}
                    focus={inspect}
                    pick={(id) => {
                      play(false);
                      look(id === inspect ? undefined : id);
                      if (matchMedia("(max-width:1050px)").matches)
                        requestAnimationFrame(() =>
                          log.current?.scrollIntoView({ block: "nearest" }),
                        );
                    }}
                  />
                  <div className="playback">
                    <div className="inline">
                      <button
                        className="plain"
                        aria-label="Earlier handoff"
                        onClick={() => step(1)}
                      >
                        <ChevronLeft />
                      </button>
                      <button
                        className="play-trigger"
                        aria-label={playing ? "Pause playback" : "Play history"}
                        onClick={() => {
                          look(undefined);
                          play(!playing);
                        }}
                      >
                        {playing ? <Pause /> : <Play />}
                      </button>
                      <button
                        className="plain"
                        aria-label="Later handoff"
                        onClick={() => step(-1)}
                      >
                        <ChevronRight />
                      </button>
                    </div>
                    <label>
                      <span>Replay</span>
                      <input
                        type="range"
                        aria-label="Handoff history"
                        min="1"
                        max={feed.length}
                        value={feed.length - index}
                        onChange={(e) =>
                          pick(feed[feed.length - Number(e.target.value)].id)
                        }
                      />
                    </label>
                    <code>
                      {feed.length - index}/{feed.length}
                    </code>
                    <button
                      className="speed"
                      aria-label="Change replay speed"
                      onClick={() => rate(speed === 4 ? 1 : speed * 2)}
                    >
                      {speed}×
                    </button>
                  </div>
                </>
              ) : mode === "heatmap" ? (
                <Heatmap data={data} drill={drill} />
              ) : (
                <Timings data={data} select={pick} />
              )}
            </section>
            <section className="room-log" ref={log}>
              <Trace
                data={data}
                current={current}
                inspect={inspect}
                close={() => look(undefined)}
                select={pick}
                open={open}
              />
            </section>
          </div>
        ) : (
          <div className="empty room-empty">
            <Network />
            <h3>Waiting for the first handoff</h3>
            <p>Connect an intake source or load a historical comparison.</p>
            <button onClick={() => desk.go("plugins")}>
              Explore plugins <ArrowRight />
            </button>
          </div>
        )}
        {!wide && <Actions desk={desk} data={data} />}
        <small className="control-note">
          Replay follows the latest observation for up to 180 enquiries.
          Monitoring refreshes every eight seconds. Last read {clock(data.time)}
          .
        </small>
      </div>
      <dialog
        ref={modal}
        className="traffic-dialog"
        onCancel={(e) => {
          if (generating) e.preventDefault();
        }}
      >
        <div className="between">
          <h2>Inject traffic</h2>
          <button
            className="plain"
            disabled={generating}
            aria-label="Close traffic simulator"
            onClick={() => modal.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>
          Create synthetic cases in {box.workspace}. Each case follows the
          active routing rules. No external systems will be contacted.
        </p>
        <label>
          Traffic pattern
          <select value={pattern} onChange={(e) => change(e.target.value)}>
            <option value="mixed">Mixed workload</option>
            <option value="healthy">Healthy dispatch</option>
            <option value="routing">Misrouted jobs</option>
            <option value="outage">Provider outage</option>
          </select>
        </label>
        <label>
          Handoffs
          <select value={count} onChange={(e) => size(Number(e.target.value))}>
            {[1, 4, 12, 24, 50].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
        <button
          className="primary"
          disabled={generating}
          onClick={async () => {
            if (await inject(pattern, count)) {
              modal.current?.close();
              changeScene("map");
              select(-1);
              play(false);
            }
          }}
        >
          {generating ? <LoaderCircle className="spin" /> : <Zap />}Run
          simulation
        </button>
      </dialog>
    </div>
  );
}
