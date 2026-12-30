import { useState } from "react";
import { Play, RotateCcw } from "lucide-react";
import { api } from "../api";
import { opBody } from "./data";
import { FieldVerdicts, type Preview } from "./CheckHistory";

const sample = opBody("check");
const referenceText = JSON.stringify(sample.reference, null, 2);
const outputText = JSON.stringify(sample.output, null, 2);

export default function PreviewCheck() {
  const [reference, source] = useState(referenceText);
  const [output, answer] = useState(outputText);
  const [result, show] = useState<Preview>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  function clear() {
    show(undefined);
    warn("");
  }
  async function compare() {
    clear();
    wait(true);
    try {
      show(
        await api<Preview>("developer", { op: "preview", reference, output }),
      );
    } catch (e) {
      warn(
        e instanceof Error ? e.message : "Check the connection and try again.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section
      className="wb-card wb-stack dc-preview"
      aria-label="Preview a data check"
    >
      <div className="wb-row">
        <h3>Try a data check</h3>
        <code>No key needed</code>
      </div>
      <p>
        The booking says 12A. The draft changes the seat and adds a free
        upgrade. Compare the example or paste two JSON objects.
      </p>
      <div className="dc-preview-fields">
        <label>
          Trusted reference
          <textarea
            aria-label="Trusted reference"
            disabled={busy}
            spellCheck={false}
            rows={6}
            maxLength={64000}
            value={reference}
            onChange={(e) => {
              clear();
              source(e.target.value);
            }}
          />
        </label>
        <label>
          AI output
          <textarea
            aria-label="AI output"
            disabled={busy}
            spellCheck={false}
            rows={6}
            maxLength={64000}
            value={output}
            onChange={(e) => {
              clear();
              answer(e.target.value);
            }}
          />
        </label>
      </div>
      <div className="wb-row">
        <button
          className="primary"
          disabled={busy || !reference.trim() || !output.trim()}
          onClick={compare}
        >
          <Play /> {busy ? "Checking…" : "Compare fields"}
        </button>
        <button
          disabled={busy}
          onClick={() => {
            clear();
            source(referenceText);
            answer(outputText);
          }}
        >
          <RotateCcw />
          Reset example
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {result ? (
        <div role="status">
          <FieldVerdicts row={result} />
        </div>
      ) : (
        <small>
          Checked by your local Relay server. No saved history, external calls
          or model usage. Use non-sensitive data.
        </small>
      )}
    </section>
  );
}
