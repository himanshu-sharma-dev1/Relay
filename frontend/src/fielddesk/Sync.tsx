import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { api } from "../api";
import type { PageProps } from "../operations/shared";

export default function Sync({ desk }: PageProps) {
  const [busy, wait] = useState(false),
    [feedback, note] = useState(""),
    [error, warn] = useState("");
  async function run() {
    wait(true);
    note("");
    warn("");
    try {
      const { checked } = await api<{ checked: number }>("fielddesk", {
        op: "sync",
      });
      await desk.load();
      note(checked + " checked");
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {error && <span role="alert">{error}</span>}
      {feedback && <small role="status">{feedback}</small>}
      <button
        type="button"
        disabled={busy}
        onClick={run}
        title="Check local request files and reviewed drafts. No model calls."
      >
        <RefreshCw className={busy ? "spin" : ""} />
        {busy ? "Checking…" : "Sync Fielddesk"}
      </button>
    </>
  );
}
