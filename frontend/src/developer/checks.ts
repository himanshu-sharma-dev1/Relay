import { localPort, agentWorkflow } from "./n8n";
import { opBody } from "./data";

export type Permission = "check" | "ingest";
export type Codes = "match" | "changed" | "missing" | "extra" | "type";
export type DataCheck = {
  id: number;
  application: number;
  client: number;
  trace: number | null;
  state: "hold" | "match" | "reported_match" | "reported_mismatch";
  request_id: string;
  fields: Record<string, Codes>;
  observed: Record<string, Codes> | null;
  created: string;
  reported: string | null;
};
export const labels = {
  hold: "Hold",
  match: "Source matches",
  reported_match: "App reports a match",
  reported_mismatch: "App reports a mismatch",
} as const;

export const languages = ["Python", "Node.js", "cURL", "n8n"] as const;
export type Language = (typeof languages)[number];
export function connectSample(kind: Permission, language: Language) {
  const check = kind === "check";
  const env = check ? "RELAY_CHECK_KEY" : "RELAY_TRACE_KEY";
  const endpoint =
    "http://127.0.0.1:" +
    localPort +
    "/api/v1/sdk/" +
    (check ? "check" : "traces");
  const sample = opBody(check ? "check" : "traces");
  // A stable sample makes retries idempotent.
  const body = check
    ? { ...sample, request_id: "example-001" }
    : { ...sample, trace_id: "example-001" };
  const json = JSON.stringify(body, null, 2);
  if (language === "Python")
    return [
      "import json, os, urllib.request",
      "",
      "payload = " + json,
      "req = urllib.request.Request(",
      '    "' + endpoint + '",',
      "    data=json.dumps(payload).encode(),",
      "    headers={",
      '        "Authorization": "Bearer " + os.environ["' + env + '"],',
      '        "Content-Type": "application/json",',
      "    },",
      ")",
      "with urllib.request.urlopen(req, timeout=10) as response:",
      "    print(json.load(response))",
    ].join("\n");
  if (language === "Node.js")
    return [
      'const response = await fetch("' + endpoint + '", {',
      '  method: "POST",',
      "  headers: {",
      '    "Authorization": "Bearer " + process.env.' + env + ",",
      '    "Content-Type": "application/json",',
      "  },",
      "  body: JSON.stringify(" + json + "),",
      '  redirect: "error"',
      "})",
      "if (!response.ok) throw Error(await response.text())",
      "console.log(await response.json())",
    ].join("\n");
  if (language === "cURL")
    return (
      "printf '%s\\n' \"Authorization: Bearer $" +
      env +
      '" | curl --fail-with-body -sS --max-time 10 --header @- "' +
      endpoint +
      '" -H "Content-Type: application/json" --data-binary \'' +
      json +
      "'"
    );
  return json;
}

export function checkWorkflow(kind: Permission) {
  const [start, post] = agentWorkflow().nodes;
  const checking = kind === "check";
  const body = opBody(checking ? "check" : "traces");
  const key = checking ? "request_id" : "trace_id";
  post.name = checking ? "Check booking facts" : "Send trace to Relay";
  post.id = "compare";
  post.parameters.url =
    "http://127.0.0.1:" +
    localPort +
    "/api/v1/sdk/" +
    (checking ? "check" : "traces");
  // Keep adjacent closing braces out of n8n's expression delimiter.
  const fields = JSON.stringify({ ...body, [key]: undefined }, null, 2).slice(
    1,
    -1,
  );
  post.parameters.jsonBody =
    "={{ JSON.stringify({ " +
    key +
    ": 'n8n-' + $execution.id," +
    fields +
    " }) }}";
  return {
    name: "Relay · " + post.name,
    active: false,
    settings: { executionOrder: "v1" },
    nodes: [start, post],
    connections: {
      [start.name]: { main: [[{ node: post.name, type: "main", index: 0 }]] },
    },
  };
}
