import { useState } from "react";
import { BookOpenCheck, ArrowRight, LoaderCircle } from "lucide-react";
import { api } from "../api";
import type { PageProps } from "../operations/shared";

export default function Starter({ desk }: PageProps) {
  const [busy, wait] = useState(false),
    [error, warn] = useState("");
  async function install() {
    wait(true);
    warn("");
    try {
      const result = await api<{ revision: number }>("starter", {
        op: "install",
      });
      desk.jump("chat", "starter-" + result.revision);
    } catch (err) {
      warn((err as Error).message);
      wait(false);
    }
  }
  return (
    <section className="aw-panel aw-starter">
      <div>
        <h3>
          <BookOpenCheck />
          Try a customer support workflow
        </h3>
        <p>
          Install a sample handbook, a copilot with two versions, a reviewer,
          two labeled cases and an approval pipeline. Inspect a draft question
          before sending anything to Gemini.
        </p>
        {error && <p role="alert">{error}</p>}
      </div>
      <button onClick={install} disabled={busy}>
        {busy ? <LoaderCircle className="spin" /> : <ArrowRight />}Install
        sample project
      </button>
    </section>
  );
}
