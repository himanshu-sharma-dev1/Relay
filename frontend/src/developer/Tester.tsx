import { useState } from "react";
import { Play, LoaderCircle } from "lucide-react";
import { opBody, base, paths, call, type Op } from "./data";
export default function Tester({ refresh }: { refresh: () => void }) {
  const [op, choose] = useState<Op>("status"),
    [body, write] = useState("{}"),
    [secret, key] = useState(""),
    [answer, show] = useState(""),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const [lastId, last] = useState("");
  async function submit() {
    wait(true);
    show("");
    warn("");
    try {
      const response = await call(op, secret, JSON.parse(body));
      show(JSON.stringify(response, null, 2));
      if (response.request_id) last(response.request_id);
      refresh();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="wb-two">
      <div className="wb-card wb-stack">
        <h3>Send a local request</h3>
        <label>
          Endpoint
          <select
            disabled={busy}
            value={op}
            onChange={(e) => {
              const next = e.target.value as Op;
              choose(next);
              warn("");
              show("");
              write(
                JSON.stringify(
                  next === "receipt" ? { request_id: lastId } : opBody(next),
                  null,
                  2,
                ),
              );
            }}
          >
            {paths.map((k) => (
              <option key={k} value={k}>
                POST /{k}
              </option>
            ))}
          </select>
        </label>
        <code>{base + op}</code>
        <label>
          Client key
          <input
            type="password"
            autoComplete="off"
            placeholder="Local Relay key"
            value={secret}
            onChange={(e) => key(e.target.value)}
          />
        </label>
        <label>
          JSON body
          <textarea
            rows={8}
            spellCheck={false}
            value={body}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <p>
          {
            {
              status: "Tests this key without a model call.",
              invoke:
                "Sends the text and the published agent context to Gemini. Reusing the same request ID and text returns the stored response.",
              receipt:
                "Reads a stored result under this key without inference.",
              traces:
                "Creates one explicitly labeled example trace using the supplied timings.",
            }[op]
          }
        </p>
        <button
          disabled={busy || !secret.trim()}
          className="primary"
          onClick={submit}
        >
          {busy ? <LoaderCircle className="spin" /> : <Play />}
          {op === "invoke" ? "Invoke with Gemini" : "Send request"}
        </button>
      </div>
      <div className="wb-card wb-stack">
        <h3>Response</h3>
        {error && <p role="alert">{error}</p>}
        {answer ? (
          <pre className="dev-response">{answer}</pre>
        ) : (
          <p>
            Requests use the client key alone. Your browser session is excluded.
          </p>
        )}
      </div>
    </section>
  );
}
