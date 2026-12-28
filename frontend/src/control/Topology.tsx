import { useEffect, useRef, useState } from "react";
import { Minus, Plus, Scan } from "lucide-react";
import Device from "./Devices";
import { describe, type Handoff, type Stage } from "./model";

type Point = [number, number];
type Chart = {
  points: Record<Stage, Point>;
  paths: [Stage, string][];
  w: number;
  h: number;
};
const wide: Chart = {
  w: 840,
  h: 396,
  points: {
    source: [96, 180],
    workflow: [295, 92],
    crm: [571, 74],
    ledger: [265, 280],
    verify: [461, 255],
    result: [722, 250],
  },
  paths: [
    ["workflow", "M96 180L295 92"],
    ["ledger", "M96 180L265 280"],
    ["crm", "M295 92L403 38Q414 32 426 38L571 74"],
    ["verify", "M265 280L336 245Q348 239 356 243L461 255"],
    ["verify", "M571 74L661 117Q671 123 663 128L461 255"],
    ["result", "M461 255L568 207Q575 204 582 207L722 250"],
  ],
};
const tall: Chart = {
  w: 376,
  h: 482,
  points: {
    source: [87, 70],
    workflow: [287, 70],
    ledger: [87, 223],
    crm: [287, 223],
    verify: [87, 383],
    result: [287, 383],
  },
  paths: [
    ["workflow", "M87 70L177 34Q188 28 199 34L287 70"],
    ["ledger", "M87 70L24 100V183L87 223"],
    ["crm", "M287 70L352 100V183L287 223"],
    ["verify", "M87 223L24 253V348L87 383"],
    ["verify", "M287 223L87 383"],
    ["result", "M87 383L177 344Q188 338 199 344L287 383"],
  ],
};

function Field({ compact }: { compact: boolean }) {
  return (
    <>
      <defs>
        <pattern id="iso" width="56" height="28" patternUnits="userSpaceOnUse">
          <path
            d="M0 0L56 28M0 28L56 0"
            fill="none"
            stroke="#375861"
            opacity=".29"
            strokeWidth=".8"
          />
          <circle r="1.3" cx="28" cy="14" fill="#75a5a1" opacity=".35" />
        </pattern>
        <radialGradient id="cloud">
          <stop stopColor="#89c6d3" stopOpacity=".19" />
          <stop offset="1" stopColor="#89c6d3" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="tray-face" x1="0" x2="1" y1="0" y2="0">
          <stop stopColor="#283f4b" />
          <stop offset=".5" stopColor="#192e3c" />
          <stop offset=".51" stopColor="#0b1720" />
          <stop offset="1" stopColor="#142737" />
        </linearGradient>
        <filter id="haze" x="-120%" width="340%" y="-130%" height="360%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>
      <rect fill="url(#iso)" width="100%" height="100%" />
      {!compact && (
        <g fill="none" stroke="#4f7e87" opacity=".35" strokeWidth="1">
          <path d="M0 92L74 129L189 71L161 57L273 1M0 272L79 230L157 269L97 299L265 385M379 0L475 47L572 0M840 109L736 161L674 129L784 74L635 0M414 386L475 356L595 371L665 336L771 386" />
          {[
            [74, 129],
            [189, 71],
            [157, 269],
            [97, 299],
            [674, 129],
            [665, 336],
            [771, 386],
            [736, 161],
          ].map(([x, y]) => (
            <path
              key={x}
              d={"M" + (x - 5) + " " + y + "h10m-5 -5v10"}
              strokeWidth={1.6}
              stroke="#85becc"
            />
          ))}
        </g>
      )}
    </>
  );
}
function Wire({
  path,
  tone,
  offset,
  play,
}: {
  path: string;
  tone: string;
  offset: number;
  play: boolean;
}) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} stroke={tone} strokeWidth="9" opacity=".1" />
      <path d={path} stroke={tone} strokeWidth="3.5" opacity=".26" />
      <path
        d={path}
        stroke={tone}
        strokeWidth="1.65"
        strokeDasharray="6 5"
        opacity=".85"
      />
      {play &&
        [0, 1].map((n) => (
          <g key={n}>
            <circle fill={tone} r="10" filter="url(#haze)" opacity=".9" />
            <circle fill={tone} r="4" />
            <circle fill="white" r="2" />
            <animateMotion
              path={path}
              dur="3.4s"
              begin={-offset * 0.6 - n * 1.7 + "s"}
              repeatCount="indefinite"
            />
          </g>
        ))}
    </g>
  );
}
export default function Topology({
  row,
  focus,
  pick,
  playing,
}: {
  row: Handoff;
  focus?: Stage;
  pick: (s: Stage) => void;
  playing: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [small, responsive] = useState(false),
    [zoom, scale] = useState(1);
  const [pan, move] = useState<Point>([0, 0]);
  const drag = useRef<{ x: number; y: number; pan: Point } | null>(null);
  const { points, paths, w, h } = small ? tall : wide;
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      responsive(entry.contentRect.width < 545);
    });
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);
  function reset() {
    scale(1);
    move([0, 0]);
  }
  const animate =
    playing && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return (
    <div className="topology" ref={container}>
      <svg
        role="group"
        aria-label="Handoff service topology"
        className="system-map"
        viewBox={"0 0 " + w + " " + h}
        style={{ touchAction: zoom > 1 ? "none" : "pan-y" }}
        onPointerDown={(e) => {
          if (zoom <= 1 || (e.target as Element).closest(".machine")) return;
          drag.current = { x: e.clientX, y: e.clientY, pan };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const factor = w / e.currentTarget.getBoundingClientRect().width;
          const clamped = (value: number, max: number) =>
            Math.min(max, Math.max(-max, value));
          move([
            clamped(
              d.pan[0] + (e.clientX - d.x) * factor,
              (w * (zoom - 1)) / 2,
            ),
            clamped(
              d.pan[1] + (e.clientY - d.y) * factor,
              (h * (zoom - 1)) / 2,
            ),
          ]);
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <Field compact={small} />
        <g
          transform={
            "translate(" +
            (((1 - zoom) * w) / 2 + pan[0]) +
            " " +
            (((1 - zoom) * h) / 2 + pan[1]) +
            ") scale(" +
            zoom +
            ")"
          }
        >
          {paths.map(([id, path], i) => (
            <Wire
              key={path}
              path={path}
              tone={describe(id, row).tone}
              play={animate}
              offset={i}
            />
          ))}
          {(Object.keys(points) as Stage[]).map((id) => (
            <Device
              key={id}
              row={row}
              id={id}
              x={points[id][0]}
              y={points[id][1]}
              small={small}
              active={focus === id}
              select={pick}
            />
          ))}
        </g>
      </svg>
      <div className="zoom-tools">
        <button
          aria-label="Zoom out"
          className="icon"
          disabled={zoom <= 1}
          onClick={() => {
            move([0, 0]);
            scale(Math.max(1, zoom - 0.25));
          }}
        >
          <Minus />
        </button>
        <button aria-label="Fit topology" className="icon" onClick={reset}>
          <Scan />
        </button>
        <button
          aria-label="Zoom in"
          className="icon"
          disabled={zoom >= 2.5}
          onClick={() => scale(zoom + 0.25)}
        >
          <Plus />
        </button>
      </div>
    </div>
  );
}
