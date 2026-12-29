import { useMemo } from "react";
import {
  ReactFlow,
  Background,
  Handle,
  Position,
  MarkerType,
  Controls,
  type Node,
  type NodeProps,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  catalog,
  branches,
  triggers,
  title,
  type Step,
  type Run,
} from "./model";

type Tile = Node<{ step: Step; active: boolean; state: string }, "phase">;
function Phase({ data: { step, active, state } }: NodeProps<Tile>) {
  const [label, Icon] = catalog[step.kind],
    split = branches.includes(step.kind);
  return (
    <div className={"wf-tile " + state + (active ? " current" : "")}>
      {!triggers.includes(step.kind) && (
        <Handle type="target" position={Position.Top} />
      )}
      <Icon />
      <div>
        <small>
          {step.key} · {state || label}
        </small>
        <b>{title(step)}</b>
      </div>
      {step.kind !== "finish" && (
        <Handle
          position={Position.Bottom}
          id="next"
          type="source"
          style={{ left: split ? "26%" : "50%" }}
        />
      )}
      {split && (
        <Handle
          position={Position.Bottom}
          type="source"
          id="otherwise"
          style={{ left: "74%" }}
        />
      )}
    </div>
  );
}
const nodeTypes = { phase: Phase };
type Props = {
  nodes: Step[];
  selected: string;
  pick: (id: string) => void;
  connect?: (id: string, key: "next" | "otherwise", target: string) => void;
  run?: Run;
};
export default function Canvas({ nodes, selected, pick, connect, run }: Props) {
  const { tiles, edges } = useMemo(() => {
    const depths = new Map<string, number>(),
      edges: Edge[] = [];
    let level = 0;
    const visit = (key: string, d: number, route: string[] = []) => {
      const node = nodes.find((n) => n.key === key);
      if (!node || route.includes(key) || (depths.get(key) ?? -1) >= d) return;
      depths.set(key, d);
      level = Math.max(level, d);
      visit(node.next, d + 1, [...route, key]);
      visit(node.otherwise, d + 1, [...route, key]);
    };
    visit(nodes[0].key, 0);
    const rows = new Map<number, Set<number>>();
    const tiles: Tile[] = nodes.map((step) => {
      const used = run?.steps.filter((s) => s.node === step.key).at(-1);
      const depth = depths.get(step.key) ?? level + 1;
      const usedLanes = rows.get(depth) ?? new Set<number>();
      let lane = nodes.some((n) => n.otherwise === step.key) ? 1 : 0;
      while (usedLanes.has(lane)) lane++;
      usedLanes.add(lane);
      rows.set(depth, usedLanes);
      for (const port of ["next", "otherwise"] as const) {
        if (!nodes.some((n) => n.key === step[port])) continue;
        const branch = branches.includes(step.kind);
        const ok = port === "next";
        const color = used
          ? "var(--lime)"
          : branch && !ok
            ? "#e0a66c"
            : "#7c8ea4";
        const target = step[port];
        edges.push({
          id: step.key + port,
          source: step.key,
          target,
          sourceHandle: port,
          type: "smoothstep",
          style: { stroke: color, strokeWidth: 1.7 },
          label: branch
            ? step.kind === "review"
              ? ok
                ? "Approve"
                : "Decline"
              : ok
                ? "Yes"
                : "No"
            : undefined,
          labelStyle: { fill: color, fontSize: 12, fontWeight: 620 },
          labelBgStyle: { fill: "var(--paper)" },
          labelBgPadding: [5, 2],
          labelBgBorderRadius: 5,
          markerEnd: { type: MarkerType.ArrowClosed, color },
        });
      }
      return {
        id: step.key,
        type: "phase",
        data: {
          step,
          active: selected === step.key,
          state: used?.status || "",
        },
        position: { x: lane * 268, y: depth * 126 },
        draggable: false,
      };
    });
    return { tiles, edges };
  }, [nodes, run, selected]);
  return (
    <div className="wf-canvas" aria-label="Workflow canvas">
      <ReactFlow
        key={nodes.map((n) => n.key + n.next + n.otherwise).join("|")}
        nodeTypes={nodeTypes}
        nodes={tiles}
        edges={edges}
        onNodeClick={(_, n) => pick(n.id)}
        nodesConnectable={!!connect}
        onConnect={(e) => {
          if (e.source !== e.target)
            connect?.(
              e.source,
              e.sourceHandle === "otherwise" ? "otherwise" : "next",
              e.target,
            );
        }}
        deleteKeyCode={null}
        fitView
        fitViewOptions={{ padding: 0.24, maxZoom: 0.92 }}
        minZoom={0.17}
        maxZoom={1.4}
        zoomOnScroll={false}
        preventScrolling={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={19} color="var(--strong)" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
