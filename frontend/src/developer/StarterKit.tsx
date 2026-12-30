import { useState } from "react";
import { Box, Check, Download, LoaderCircle, Terminal } from "lucide-react";
import { request } from "../api";
import type { Application, Access } from "./data";

type Props = { app: Application; clients: Access[]; practice: boolean };
const runtimes = {
  python: { label: "Python", runtime: "3.10+", command: "python3 start.py" },
  node: { label: "Node.js", runtime: "22+", command: "node start.mjs" },
};
export async function downloadStarter(
  appId: number,
  language: keyof typeof runtimes,
) {
  const response = await request(
    "developer/starter?application=" + appId + "&language=" + language,
  );
  if (!response.headers.get("Content-Type")?.includes("application/zip"))
    throw Error("Check the workspace connection and try again.");
  const a = document.createElement("a");
  const url = URL.createObjectURL(await response.blob());
  a.href = url;
  a.download = "relay-" + language + "-" + appId + ".zip";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export default function StarterKit({ app, clients, practice }: Props) {
  const [language, pick] = useState<keyof typeof runtimes>("python");
  const [busy, mark] = useState(false);
  const [error, fail] = useState("");
  const [done, setDone] = useState(false);
  const active = clients.some((g) => g.enabled && g.kind === "ingest");
  const runtime = runtimes[language];
  async function download() {
    if (busy) return;
    mark(true);
    fail("");
    setDone(false);
    try {
      await downloadStarter(app.id, language);
      setDone(true);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Could not download the kit.");
    } finally {
      mark(false);
    }
  }
  return (
    <div className="dev-kit">
      <div className="wb-stack">
        <h3>
          <Box />
          Connect {app.name}
        </h3>
        <p>
          Run one example on this computer, then replace the calculation with
          your own code. The archive includes the SDK and a small command-line
          app. No keys or private records are included.
        </p>
        <div className="wb-row start">
          <select
            aria-label="Starter language"
            value={language}
            disabled={busy}
            onChange={(e) => {
              pick(e.target.value as keyof typeof runtimes);
              fail("");
              setDone(false);
            }}
          >
            {Object.entries(runtimes).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label} {item.runtime}
              </option>
            ))}
          </select>
          <button className="primary" disabled={busy} onClick={download}>
            {busy ? (
              <LoaderCircle className="spin" />
            ) : done ? (
              <Check />
            ) : (
              <Download />
            )}
            Download {runtime.label} kit
          </button>
        </div>
        <small role="status">
          {done ? "Archive prepared · " : ""}
          {practice
            ? "Practice only · scripted responses"
            : "Private workspace · hosted calls are optional"}
        </small>
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="wb-stack">
        <h3>
          <Terminal />
          First trace
        </h3>
        <ol>
          <li>Extract the ZIP and open a terminal in its folder.</li>
          <li>
            {active
              ? "Use a trace key assigned to this application."
              : "Create a trace key for this application in Client access below."}{" "}
            Set <code>RELAY_TRACE_KEY</code> in your server environment.
          </li>
          <li>
            Run the command and open the printed link to see the four spans. No
            model call is needed.
          </li>
        </ol>
        <pre>{runtime.command} trace</pre>
        <small>
          The included README covers agent invocation, receipt reads and retries
          with a second key.
        </small>
      </div>
    </div>
  );
}
