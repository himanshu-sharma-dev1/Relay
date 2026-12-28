import type { CSSProperties } from "react";
import {
  Database,
  FileText,
  ListChecks,
  Network,
  ShieldCheck,
  CircleAlert,
  Clock,
} from "lucide-react";
import { describe, type Stage, type Handoff } from "./model";
const symbols = {
  source: FileText,
  workflow: Network,
  crm: Database,
  ledger: ListChecks,
  verify: ShieldCheck,
  result: CircleAlert,
};
const lid =
  "M-48 -3 Q-54 0 -48 3 L-7 24 Q0 28 7 24 L48 3 Q54 0 48 -3 L7 -24 Q0 -28 -7 -24 Z";
function Layer({ height, active }: { height: number; active: boolean }) {
  return (
    <g transform={"translate(0 " + height + ")"}>
      <path
        d="M-51 0 L-51 10 Q-51 12 -47 14 L-7 34 Q0 38 7 34 L47 14 Q51 12 51 10 V0Z"
        fill="url(#tray-face)"
        stroke="currentColor"
        strokeOpacity=".42"
      />
      <path
        d="M0 25 V36L48 13Q51 12 51 10V0Z"
        fill="currentColor"
        opacity=".13"
      />
      <path
        d={lid}
        fill="#11212c"
        stroke="currentColor"
        strokeOpacity={active ? ".98" : ".5"}
      />
      <path d={lid} fill="currentColor" opacity={active ? ".23" : ".05"} />
      <path
        d="M-45 5L-6 25Q0 28 6 25L46 5"
        fill="none"
        stroke="currentColor"
        opacity={active ? 1 : 0.53}
        strokeWidth="1.7"
      />
      {[-40, -34, -28].map((x) => (
        <circle key={x} cx={x} cy={31 + x * 0.5} r="1.15" fill="currentColor" />
      ))}
      <path
        d="M8 27L25 18"
        stroke="currentColor"
        strokeWidth={active ? 2 : 1}
        opacity={active ? ".95" : ".54"}
      />
    </g>
  );
}
function Cylinder() {
  return (
    <g transform="translate(0 -24)">
      {[0, -12, -24].map((offset, i) => (
        <g key={offset} transform={"translate(0 " + offset + ")"}>
          <path
            d="M-29 0V10 A29 13 0 0 0 29 10 V0"
            fill="#103842"
            stroke="currentColor"
            strokeOpacity=".9"
          />
          <path
            d="M-29 0V10 A29 13 0 0 0 29 10 V0"
            fill="url(#tray-face)"
            opacity=".55"
          />
          <ellipse rx={29} ry={13} fill="#12444b" stroke="currentColor" />
          <circle cx="-17" cy={16} r={1.3} fill="currentColor" />
          {i === 2 && (
            <ellipse rx={21} ry={9} fill="currentColor" opacity=".22" />
          )}
        </g>
      ))}
    </g>
  );
}
export default function Device({
  row,
  id,
  x,
  y,
  small,
  active,
  select,
}: {
  row: Handoff;
  id: Stage;
  x: number;
  y: number;
  small: boolean;
  active: boolean;
  select: (s: Stage) => void;
}) {
  const { name, label, tone } = describe(id, row);
  const Icon =
    id === "result" && row.status === "verified"
      ? ShieldCheck
      : id === "result" && row.status === "pending"
        ? Clock
        : symbols[id];
  const relay = id === "verify";
  const cut = label.length > 17 ? label.slice(0, 15) + "…" : label;
  return (
    <g
      className={"machine" + (active ? " active" : "")}
      role="button"
      tabIndex={0}
      aria-label={"Inspect " + name + " node"}
      onClick={() => select(id)}
      onKeyDown={(e) => {
        if (["Enter", " "].includes(e.key)) {
          e.preventDefault();
          select(id);
        }
      }}
      style={{ color: tone, "--tone": tone } as CSSProperties}
      transform={
        "translate(" +
        x +
        " " +
        y +
        ") scale(" +
        (small ? 0.79 : relay ? 1.1 : 1) +
        ")"
      }
    >
      <ellipse
        rx="95"
        ry="51"
        fill="url(#cloud)"
        opacity=".8"
        className="aura"
      />
      <ellipse
        rx="72"
        ry="35"
        stroke="currentColor"
        strokeOpacity=".27"
        strokeDasharray="3 5"
        fill="none"
      />
      <ellipse
        rx="59"
        ry="29"
        stroke="currentColor"
        strokeOpacity=".4"
        fill="none"
      />
      <ellipse
        className="selection"
        rx="64"
        ry="32"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeDasharray="21 6"
      />
      <ellipse
        rx="51"
        ry="21"
        fill="currentColor"
        opacity=".23"
        filter="url(#haze)"
      />
      {relay && <Layer height={-3} active={false} />}
      <Layer height={relay ? -17 : -8} active={false} />
      <Layer height={relay ? -31 : -19} active={true} />
      {id === "crm" ? (
        <Cylinder />
      ) : relay ? (
        <g transform="translate(0 -53)">
          <ellipse
            cy="7"
            rx="30"
            ry="15"
            fill="currentColor"
            opacity=".28"
            filter="url(#haze)"
          />
          <path
            d="M-23 0 L0 -12L23 0V23L0 35L-23 23Z"
            fill="#1f382a"
            stroke="currentColor"
          />
          <path d="M-23 0L0 12V35L-23 23Z" fill="currentColor" opacity=".35" />
          <path d="M-23 0L0 -12L23 0L0 12Z" fill="#ccff88" />
          <path
            d="M-13 -1L-8 -4L-1 -1L7 -5L13 -2L3 3L5 5L0 7L-6 4L-4 2Z"
            fill="#1c3c16"
          />
          <path
            d="M0 12V35M7 17L16 12M7 22L12 19"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          />
        </g>
      ) : (
        <g className="glyph">
          <path
            d="M-22 -32L0 -43L22 -32 L0 -21Z"
            fill="currentColor"
            opacity=".23"
          />
          <rect
            x={-18}
            y={-57}
            width={36}
            height={35}
            rx={10}
            fill="#101a24"
            stroke="currentColor"
            strokeWidth={1.5}
          />
          <rect
            x={-18}
            y={-57}
            width={36}
            height={35}
            rx={10}
            fill="currentColor"
            opacity=".17"
          />
          <Icon x={-10} y={-50} width={21} height={21} strokeWidth={1.8} />
        </g>
      )}
      <g className="machine-label" transform="translate(0 41)">
        <rect
          x={-72}
          y={-7}
          width={144}
          height={44}
          rx={9}
          fill="#081014"
          opacity=".89"
        />
        <text
          textAnchor="middle"
          y="8"
          fontSize="15"
          fontWeight="720"
          fill="#edf5f6"
        >
          {name}
        </text>
        <text
          textAnchor="middle"
          y="27"
          fontSize="12"
          fontFamily="var(--mono)"
          fill="currentColor"
        >
          {cut}
        </text>
      </g>
    </g>
  );
}
