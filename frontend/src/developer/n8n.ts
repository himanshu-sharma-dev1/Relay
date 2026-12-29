import sample from "../../../examples/n8n-agent.json";

// API examples run on the host. Only the bounded local practice launchers use another port.
export const localPort = ["1655", "11655"].includes(location.port)
  ? location.port
  : "1654";
export const forWorkspace = (text: string) =>
  text.replaceAll("127.0.0.1:1654", "127.0.0.1:" + localPort);
export function agentWorkflow() {
  const graph = structuredClone(sample);
  for (const { parameters: p } of graph.nodes)
    if (p.url) p.url = forWorkspace(p.url);
  return graph;
}

export function intakeWorkflow(input: {
  text: string;
  reference: string;
  priority: string;
}) {
  const [start, post] = agentWorkflow().nodes;
  post.name = "Queue work in Relay";
  post.id = "intake";
  post.parameters.url =
    "http://127.0.0.1:" + localPort + "/api/v1/workflows/intake";
  post.parameters.jsonBody =
    "={{ JSON.stringify({ request_id: 'n8n-' + $execution.id, input: " +
    JSON.stringify(input) +
    " }) }}";
  return {
    name: "Relay · queue a webhook request",
    active: false,
    settings: { executionOrder: "v1" },
    nodes: [start, post],
    connections: {
      [start.name]: { main: [[{ node: post.name, type: "main", index: 0 }]] },
    },
  };
}
