import { useState } from "react";
import { Download, Copy, Check } from "lucide-react";
import { Tabs, saveFile } from "../workbench/shared";
import { agentWorkflow, forWorkspace, localPort } from "./n8n";
const recipes = {
  "Python SDK": {
    text: "Install from the Relay checkout. Set RELAY_CLIENT_KEY to an invocation key in your process environment. Use one stable request ID per input.",
    command: "python -m pip install ./clients/python",
    code: 'from relay_sdk import Client\n\napp = Client()\nprint(app.status())\nrun = app.invoke("My parcel arrived damaged.", request_id="parcel-0001")\nassert app.receipt("parcel-0001") == run\nprint(run["passed"], run["output"])',
  },
  "Node.js": {
    text: "Run this on a Node.js 22 server or in a local script. Set RELAY_CLIENT_KEY for the published agent and RELAY_TRACE_KEY for trace intake. Repeating the same request ID and text reads the saved result. Keep keys out of browser code.",
    command:
      'node examples/fielddesk/connected.mjs parcel-0001 "My parcel arrived damaged."',
    code: 'import { RelayClient } from "./clients/node/index.mjs"\n\nconst app = new RelayClient()\nconst result = await app.invoke("My parcel arrived damaged.", "parcel-0001")\nconst saved = await app.receipt("parcel-0001")\nconsole.log(result.run_id, result.passed, saved.run_id)',
  },
  Tracing: {
    text: "Use a trace key as RELAY_TRACE_KEY. Instrument your own code with nested Python timers. Arguments and return values stay in the app. Keep span names generic.",
    command: "python -m pip install ./clients/python",
    code: 'import os\nfrom relay_sdk import Client, observe\n\napp = Client(os.environ["RELAY_TRACE_KEY"])\n\n@observe("Normalize", kind="tool")\ndef normalize(value):\n    return value.strip().lower()\n\nwith app.trace("Support intake") as trace:\n    with trace.span("Prepare", "chain"):\n        normalize("Where is my order?")\nprint(trace.receipt)',
  },
  OpenTelemetry: {
    text: "Choose a trace key for RELAY_TRACE_KEY. Send uncompressed OTLP/HTTP protobuf to http://127.0.0.1:1654/api/v1/otlp/v1/traces with Bearer authorization. This example checks a training invoice in a separate process. Use generic span and model names.",
    command:
      "python -m pip install opentelemetry-sdk opentelemetry-exporter-otlp-proto-http",
    code: "python examples/fielddesk/otel.py",
  },
  LangChain: {
    text: "Attach the callback to an existing runnable. This example runs two Python steps without a hosted call, using RELAY_TRACE_KEY.",
    command: 'python -m pip install "./clients/python[langchain]"',
    code: "python examples/fielddesk/observed.py",
  },
  Django: {
    text: "Install the SDK, allow specific service routes and add the middleware in settings. Relay records request duration, HTTP status and nested spans. Health and authentication routes are excluded.",
    command: "python -m pip install ./clients/python",
    code: 'import os\nRELAY_TRACE_PREFIXES = ["/orders"]\nRELAY_TRACE_KEY = os.environ["RELAY_TRACE_KEY"]\nMIDDLEWARE += ["relay_sdk.middleware.RelayMiddleware"]',
  },
  FastAPI: {
    text: "Attach the ASGI middleware to a local API. Use @observe on nested functions. Paths, headers, arguments and response bodies stay in your app.",
    command: "python -m pip install ./clients/python",
    code: 'import os\nfrom relay_sdk import Client\nfrom relay_sdk.middleware import RelayASGI\napp.add_middleware(RelayASGI, client=Client(os.environ["RELAY_TRACE_KEY"]), prefixes=["/orders"])',
  },
  Gemini: {
    text: "Opt in around a hosted Gemini call in your own process. Usage comes from the provider. Streaming time measures the first text chunk. Running this example spends one hosted request.",
    command: "python -m pip install ./clients/python google-genai",
    code: 'import os\nfrom google import genai\nfrom relay_sdk import Client\nfrom relay_sdk.gemini import stream\nobserver = Client(os.environ["RELAY_TRACE_KEY"])\nwith observer.trace("Parcel support") as t:\n    for chunk in stream(t, genai.Client(), model="gemini-3.5-flash-lite", contents="Say hello"):\n        print(chunk.text or "", end="")\nprint(t.receipt or t.error)',
  },
  n8n: {
    text: "Import this manual workflow into an n8n instance running directly on this computer. In each HTTP node, select a Header Auth credential named Authorization with value Bearer followed by a space and the invocation key. The file contains no keys.",
    command: "Manual trigger → Ask Relay → Read saved receipt",
    code: "POST /api/v1/sdk/invoke\nPOST /api/v1/sdk/receipt\n\nUse a published text agent. A new execution ID requests a new draft. For a queue without inference, open Flow builder → AI workflows → Webhook inbox → Triggers.",
  },
  MCP: {
    text: "Run the optional stdio server as a local MCP tool in a client that inherits RELAY_CLIENT_KEY. Pin it to a published agent. Keep approval enabled before invoking Gemini.",
    command: 'python -m pip install "./clients/python[mcp]"',
    code: '{\n  "mcpServers": {\n    "relay": {\n      "command": "relay-mcp",\n      "args": []\n    }\n  }\n}\n\nTools available\nrelay_status()\nrelay_invoke(text, request_id)\nrelay_receipt(request_id)',
  },
  HTTP: {
    text: "Any local app can POST JSON to a scoped endpoint. An invocation key can read status and receipts. A trace key can read status and write timing data. Cloud-hosted Zapier and Make cannot connect to this loopback listener.",
    command: "POST http://127.0.0.1:1654/api/v1/sdk/status",
    code: 'curl --fail-with-body -X POST http://127.0.0.1:1654/api/v1/sdk/status -H "Authorization: Bearer $RELAY_CLIENT_KEY" -H "Content-Type: application/json" -d \'{}\'',
  },
};
export function Snippet({ value }: { value: string }) {
  const [message, say] = useState("");
  return (
    <div className="dev-snippet">
      <pre>{value}</pre>
      <button
        aria-label="Copy snippet"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            say("Copied");
          } catch {
            say("Select text to copy");
          }
          setTimeout(() => say(""), 2000);
        }}
      >
        {message ? (
          <>
            <Check />
            {message}
          </>
        ) : (
          <Copy />
        )}
      </button>
    </div>
  );
}
export default function Guide({
  initial,
  remember,
}: {
  initial?: string;
  remember: (id: string) => void;
}) {
  const [selected, pick] = useState<keyof typeof recipes>(
    () =>
      (Object.keys(recipes) as (keyof typeof recipes)[]).find(
        (key) => key === initial,
      ) ?? "Python SDK",
  );
  const item = recipes[selected];
  return (
    <section className="wb-stack wb-card">
      <Tabs
        tabs={Object.keys(recipes) as (keyof typeof recipes)[]}
        value={selected}
        onChange={(id) => {
          pick(id);
          remember(id);
        }}
      />
      <h3>{selected}</h3>
      <p>{forWorkspace(item.text)}</p>
      <small>
        Server environment · <code>RELAY_PORT={localPort}</code> ·{" "}
        {localPort === "1654" ? "Private workspace" : "Practice keys only"}
      </small>
      {selected === "Gemini" && localPort !== "1654" ? (
        <p>
          Practice never calls Google. For the hosted Gemini example, switch to
          the private workspace.
        </p>
      ) : (
        <>
          <Snippet value={forWorkspace(item.command)} />
          <Snippet value={forWorkspace(item.code)} />
        </>
      )}
      {selected === "n8n" && (
        <button
          className="primary"
          onClick={() => saveFile("relay-n8n", agentWorkflow())}
        >
          <Download />
          Download n8n workflow
        </button>
      )}
    </section>
  );
}
