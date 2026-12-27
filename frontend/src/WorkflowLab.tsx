import { useState } from "react";
import { FlaskConical, Play, LoaderCircle } from "lucide-react";
import { api, type Status } from "./api";
import type { Desk } from "./useInbox";

export default function WorkflowLab({ desk }: { desk: Desk }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [scenario, setScenario] = useState("unassigned");
  async function run() {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ id: number; key: string; status: Status }>(
        "demo/handoff",
        { scenario },
      );
      desk.go("inbox", { q: data.key });
      desk.open(data.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The test failed.");
      setBusy(false);
    }
  }
  return (
    <section className="lab">
      <div>
        <h3>
          <FlaskConical />
          Local n8n lab
        </h3>
        <p>
          Save a synthetic enquiry, send it through n8n and read the local CRM
          simulator independently. The test clock starts six minutes after
          submission.
        </p>
      </div>
      <div className="inline">
        <select
          aria-label="Lab scenario"
          disabled={busy}
          value={scenario}
          onChange={(e) => setScenario(e.target.value)}
        >
          <option value="unassigned">Missing owner</option>
          <option value="success">Healthy handoff</option>
          <option value="dropped">Skip the trigger</option>
        </select>
        <button className="primary" disabled={busy} onClick={run}>
          {busy ? <LoaderCircle className="spin" /> : <Play />}
          {busy ? "Running…" : "Run handoff"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
