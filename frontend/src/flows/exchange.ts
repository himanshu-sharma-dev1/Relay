import {
  type Draft,
  type Block,
  type Graph,
  type Wire,
  type Port,
  type Kind,
  fields,
  keys,
  ports,
} from "./model";

export type External = {
  source: "n8n" | "Langflow";
  graph: Graph;
  labels: Record<string, string>;
};
type ObjectMap = Record<string, unknown>;
function object(v: unknown): v is ObjectMap {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function check(
  v: unknown,
  message = "Choose a Relay flow, n8n workflow or Langflow JSON export.",
): asserts v {
  if (!v) throw Error(message);
}
function coordinate(v: unknown) {
  check(
    typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 12000,
    "Keep node positions within 12,000 units of the canvas origin.",
  );
  return Math.round(v);
}
function ref(v: unknown) {
  check(typeof v === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(v));
  return v;
}
function portable(data: ObjectMap): Draft {
  check(
    data.format === "relay.flow/1" &&
      typeof data.name === "string" &&
      data.name.length <= 70 &&
      object(data.graph),
  );
  const { nodes, edges } = data.graph;
  check(
    Array.isArray(nodes) &&
      nodes.length <= 32 &&
      nodes.length > 0 &&
      Array.isArray(edges) &&
      edges.length <= 62,
  );
  const clean = nodes.map((n): Block => {
    check(object(n) && keys.includes(n.kind as Kind));
    const block: Block = {
      kind: n.kind as Kind,
      id: ref(n.id),
      x: coordinate(n.x),
      y: coordinate(n.y),
    };
    if (n.field !== undefined) {
      check(typeof n.field === "string" && Object.hasOwn(fields, n.field));
      block.field = n.field as keyof typeof fields;
    }
    if (n.value !== undefined) {
      check(typeof n.value === "string" && n.value.length <= 180);
      block.value = n.value;
    }
    check((n.kind === "condition") === (block.field !== undefined));
    check(
      ["condition", "tag", "note", "assign", "snooze", "priority"].includes(
        block.kind,
      ) ===
        (block.value !== undefined),
    );
    return block;
  });
  const known = new Map(clean.map((n) => [n.id, n.kind]));
  check(known.size === clean.length);
  const links = edges.map((e): Wire => {
    check(object(e));
    const source = ref(e.source),
      target = ref(e.target);
    check(
      known.has(source) &&
        known.has(target) &&
        ports(known.get(source)!).includes(e.port as Port),
    );
    return { source, target, port: e.port as Port };
  });
  return {
    name: data.name,
    graph: { nodes: clean, edges: links },
    dirty: true,
  };
}
export function decode(value: unknown): Draft | External {
  const raw = Array.isArray(value) && value.length === 1 ? value[0] : value;
  check(object(raw));
  if (raw.format === "relay.flow/1") return portable(raw);
  const lang = object(raw.data) && Array.isArray(raw.data.nodes);
  const body = (lang ? raw.data : raw) as ObjectMap;
  check(
    Array.isArray(body.nodes) &&
      (lang ? Array.isArray(body.edges) : object(body.connections)),
  );
  check(
    body.nodes.length > 0 && body.nodes.length <= 80,
    "External previews support 1–80 nodes.",
  );
  const labels: Record<string, string> = {},
    lookup = new Map<string, string>();
  const edges: Wire[] = [];
  const nodes = body.nodes.map((n, i): Block => {
    check(object(n));
    const label = lang && object(n.data) ? n.data.type : n.type;
    const reference = lang ? n.id : n.name;
    check(typeof reference === "string" && !lookup.has(reference));
    const id = "external-" + i;
    lookup.set(reference, id);
    labels[id] =
      typeof label === "string" && /^[a-zA-Z0-9_.-]{1,72}$/.test(label)
        ? label.split(".").at(-1)!
        : "Component";
    const pos = n.position;
    const x = Array.isArray(pos) ? pos[0] : object(pos) ? pos.x : (i % 5) * 282;
    const y = Array.isArray(pos)
      ? pos[1]
      : object(pos)
        ? pos.y
        : Math.floor(i / 5) * 158;
    return { id, kind: "evidence", x: coordinate(x), y: coordinate(y) };
  });
  function connect(a: unknown, b: unknown) {
    check(typeof a === "string" && typeof b === "string");
    const source = lookup.get(a),
      target = lookup.get(b);
    check(source && target, "A referenced component is missing.");
    if (!edges.some((e) => e.source === source && e.target === target))
      edges.push({ source, target, port: "next" });
    check(
      edges.length <= 160,
      "External previews support up to 160 connections.",
    );
  }
  if (lang && Array.isArray(body.edges))
    for (const edge of body.edges) {
      check(object(edge));
      connect(edge.source, edge.target);
    }
  if (!lang && object(body.connections))
    for (const [from, groups] of Object.entries(body.connections)) {
      check(object(groups));
      for (const outputs of Object.values(groups)) {
        check(Array.isArray(outputs));
        for (const group of outputs) {
          if (!group) continue;
          check(Array.isArray(group));
          for (const target of group) {
            check(object(target));
            connect(from, target.node);
          }
        }
      }
    }
  return { source: lang ? "Langflow" : "n8n", graph: { nodes, edges }, labels };
}
export async function readFile(file: File) {
  check(file.size <= 1024 * 1024, "Choose a JSON file under 1 MB.");
  let object: unknown;
  try {
    object = JSON.parse(await file.text());
  } catch {
    throw Error("Invalid JSON. Check your file and try again.");
  }
  return decode(object);
}
export function download(draft: Draft) {
  const { name, graph } = draft;
  const blob = new Blob(
    [JSON.stringify({ format: "relay.flow/1", name, graph }, null, 2)],
    { type: "application/json" },
  );
  const element = document.createElement("a");
  element.href = URL.createObjectURL(blob);
  element.download = "relay-flow.json";
  element.click();
  setTimeout(() => URL.revokeObjectURL(element.href), 1000);
}
