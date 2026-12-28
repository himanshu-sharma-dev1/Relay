import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  ReactFlow,
  MiniMap,
  Background,
  Handle,
  Position,
  MarkerType,
  type Node,
  type NodeProps,
  type Edge,
  useNodesState,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/style.css";
import {
  ZoomIn,
  ZoomOut,
  Scan,
  ArrowRight,
  Plug,
  Check,
  Maximize2,
  Minimize2,
  GripHorizontal,
} from "lucide-react";
import {
  catalog,
  caption,
  ports,
  type Graph,
  type Block,
  type Port,
  type Trace,
  type Report,
  type Wire,
} from "./model";
import type { External } from "./exchange";

type StepNode = Node<
  {
    block: Block;
    external?: string;
    active: boolean;
    phase: "used" | "inspect" | "skip" | "idle";
    index: number;
    visits?: number;
  },
  "step"
>;
const StepCard = ({ data }: NodeProps<StepNode>) => {
  const { block: n, active, phase, external, index } = data;
  const [label, Icon, color] = catalog[n.kind];
  const Symbol = external ? Plug : Icon;
  return (
    <div
      className={
        "flow-step " +
        phase +
        (active ? " chosen" : "") +
        (external ? " foreign" : "")
      }
      style={{ "--tint": external ? "#7ec0ec" : color } as CSSProperties}
    >
      {(n.kind !== "start" || external) && (
        <Handle
          position={external ? Position.Left : Position.Top}
          type="target"
          isConnectable={!external}
        />
      )}
      <div className="block-glyph">
        <Symbol />
      </div>
      <div>
        <b>{external || label}</b>
        <small>{external ? "Component " + (index + 1) : caption(n)}</small>
      </div>
      {data.visits !== undefined ? (
        <span className="node-visits" aria-label={data.visits + " visits"}>
          {data.visits}
        </span>
      ) : phase === "used" ? (
        <Check className="block-done" />
      ) : (
        <GripHorizontal className="block-grip" />
      )}
      {ports(n.kind).map((port, i) => {
        const pos = port === "next" ? "50%" : i ? "77%" : "23%";
        return (
          <div key={port}>
            {port !== "next" && (
              <span className={"port-label " + port} style={{ left: pos }}>
                {port}
              </span>
            )}
            <Handle
              type="source"
              position={external ? Position.Right : Position.Bottom}
              id={port}
              isConnectable={!external}
              style={external ? {} : { left: pos }}
              className={"port-" + port}
            />
          </div>
        );
      })}
    </div>
  );
};
const nodeTypes = { step: StepCard };
const viewport = { padding: { x: 22, top: 37, bottom: 55 }, maxZoom: 1.13 };
type Props = {
  graph: Graph;
  selected?: string;
  choose: (id?: string) => void;
  connect: (edge: Wire) => void;
  move: (id: string, x: number, y: number) => void;
  version: number;
  report?: Report;
  trace?: Trace;
  step?: number;
  external?: External;
  full: boolean;
  expand: () => void;
  disabled: boolean;
};
export default function Canvas({
  graph,
  selected,
  choose,
  connect,
  move,
  version,
  trace,
  report,
  step,
  external,
  full,
  expand,
  disabled,
}: Props) {
  const [instance, ready] = useState<ReactFlowInstance<StepNode, Edge>>();
  const locked = !!external || disabled;
  const mapped = useMemo(
    () =>
      graph.nodes.map((n, index): StepNode => {
        const at = trace?.steps.findIndex((s) => s.id === n.id) ?? -1;
        const phase = trace
          ? at < 0 || at > (step ?? 99)
            ? "skip"
            : at === step
              ? "inspect"
              : "used"
          : report
            ? report.visits[n.id]
              ? "used"
              : "skip"
            : "idle";
        return {
          id: n.id,
          type: "step",
          position: { x: n.x, y: n.y },
          ariaLabel:
            "Step " +
            (external?.labels[n.id] || catalog[n.kind][0]) +
            " · " +
            n.id,
          data: {
            block: n,
            visits: report ? report.visits[n.id] || 0 : undefined,
            index,
            external: external?.labels[n.id],
            active: n.id === selected,
            phase,
          },
        };
      }),
    [graph, selected, external, trace, step, report],
  );
  const [nodes, setNodes, onNodesChange] = useNodesState<StepNode>(mapped);
  useEffect(() => {
    setNodes(mapped);
  }, [mapped, setNodes]);
  const edges = useMemo(
    () =>
      graph.edges.map((e, i): Edge => {
        const pos =
          trace?.steps.findIndex(
            (s) => s.id === e.source && s.port === e.port,
          ) ?? -1;
        const count = report?.branches[e.source + ":" + e.port] || 0;
        const active = !!count || (pos >= 0 && pos < (step ?? 99));
        const stroke = active
          ? "#bcf470"
          : trace || report
            ? "#434e59"
            : e.port === "yes"
              ? "#64ddbb"
              : e.port === "no"
                ? "#ed9c77"
                : "#8296af";
        return {
          id: "wire-" + i,
          source: e.source,
          sourceHandle: e.port,
          target: e.target,
          type: "smoothstep",
          ...(report
            ? {
                label: count,
                labelStyle: {
                  fill: active ? "#d3fc9f" : "#90a5bc",
                  fontSize: 12,
                  fontWeight: 700,
                },
                labelBgStyle: {
                  fill: "#101721",
                  stroke: active ? "#718c46" : "#455565",
                },
                labelBgBorderRadius: 5,
                labelBgPadding: [6, 4] as [number, number],
              }
            : {}),
          animated:
            active && !matchMedia("(prefers-reduced-motion: reduce)").matches,
          style: {
            stroke,
            strokeWidth: report
              ? 1.8 + (3 * count) / Math.max(report.cases.length, 1)
              : active
                ? 3
                : 2.1,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: stroke,
            width: report ? 9 : 13,
            height: report ? 9 : 13,
          },
        };
      }),
    [graph, trace, step, report],
  );
  useEffect(() => {
    if (!instance) return;
    let frame = requestAnimationFrame(() => instance?.fitView(viewport));
    function resized() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => instance?.fitView(viewport));
    }
    window.addEventListener("resize", resized);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resized);
    };
  }, [instance, version, full]);
  return (
    <div
      className="flow-field"
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const id = (e.target as Element).closest<HTMLElement>(
          ".react-flow__node",
        )?.dataset.id;
        if (id && !disabled) {
          e.preventDefault();
          choose(id);
        }
      }}
    >
      <ReactFlow<StepNode, Edge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onInit={ready}
        onNodeClick={(_, n) => choose(n.id)}
        onNodeDragStop={(_, n) => {
          if (!locked)
            move(n.id, Math.round(n.position.x), Math.round(n.position.y));
        }}
        onPaneClick={() => choose(undefined)}
        onConnect={(e) => {
          if (!locked && e.source && e.target && e.source !== e.target)
            connect({
              source: e.source,
              target: e.target,
              port: (e.sourceHandle || "next") as Port,
            });
        }}
        fitView
        fitViewOptions={viewport}
        nodesDraggable={!locked}
        nodesConnectable={!locked}
        elementsSelectable={false}
        snapToGrid
        snapGrid={[12, 12]}
        minZoom={0.12}
        maxZoom={2.3}
        deleteKeyCode={null}
        panOnDrag={true}
        zoomOnDoubleClick={false}
        onlyRenderVisibleElements={false}
      >
        <Background color="#334554" gap={19} size={1.25} />
        <MiniMap
          nodeColor={(n) => catalog[(n as StepNode).data.block.kind][2]}
          pannable
          zoomable
          style={{ width: 119, height: 83 }}
          maskColor="rgba(5,9,16,.58)"
          nodeBorderRadius={9}
          nodeStrokeWidth={1}
        />
      </ReactFlow>
      <div className="flow-zoom">
        <button aria-label="Zoom flow out" onClick={() => instance?.zoomOut()}>
          <ZoomOut />
        </button>
        <button
          aria-label="Fit flow"
          onClick={() => instance?.fitView(viewport)}
        >
          <Scan />
        </button>
        <button aria-label="Zoom flow in" onClick={() => instance?.zoomIn()}>
          <ZoomIn />
        </button>
        <button
          aria-label={full ? "Exit full canvas" : "Full canvas"}
          onClick={expand}
        >
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <div className="flow-readout">
        <span>{graph.nodes.length} nodes</span>
        <ArrowRight />
        {graph.edges.length} links
      </div>
    </div>
  );
}
