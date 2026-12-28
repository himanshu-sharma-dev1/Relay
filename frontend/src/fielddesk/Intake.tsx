import { useState } from "react";
import { FileText, Mail, ArrowRight } from "lucide-react";
import { Tabs } from "../workbench/shared";
export type Task = "support" | "invoice";
export type Draft = { project: Task; text: string };
export const preset = {
  support:
    "I was charged twice for my subscription this morning. How do I get this reviewed?",
  invoice:
    "Invoice EX-4002\nCurrency USD\nSubtotal 210.00\nTax 12.00\nTotal 222.00",
};
const tabs = ["Support ticket", "Invoice"] as const;
export default function Intake({
  draft,
  submit,
  cancel,
  busy,
}: {
  draft: Draft;
  submit: (v: Draft) => void;
  cancel: () => void;
  busy: boolean;
}) {
  const [project, select] = useState(draft.project),
    [text, write] = useState(draft.text),
    [error, warn] = useState("");
  return (
    <section className="wb-card wb-stack">
      <div className="wb-row">
        <h3>{project === "invoice" ? <FileText /> : <Mail />} New request</h3>
        <Tabs
          tabs={tabs}
          value={project === "support" ? tabs[0] : tabs[1]}
          onChange={(k) => {
            select(k === tabs[0] ? "support" : "invoice");
            write("");
            warn("");
          }}
        />
      </div>
      <p>
        {project === "invoice"
          ? "Enter one invoice. Put Invoice, Currency, Subtotal, Tax and Total on separate lines."
          : "Paste a request about a shipment, payment or account. Use synthetic data for a walkthrough."}
      </p>
      <label>
        Request text
        <textarea
          maxLength={6000}
          rows={8}
          value={text}
          placeholder={preset[project]}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className="wb-row">
        <button onClick={() => write(preset[project])}>Load example</button>
        <label className="eval-file">
          <span>Import text</span>
          <input
            aria-label="Import request file"
            type="file"
            accept=".txt,.md,text/plain"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const source = f.size <= 24000 ? await f.text() : "";
              if (!source || source.length > 6000) {
                warn("Use a text file with up to 6,000 characters.");
                return;
              }
              warn("");
              write(source);
            }}
          />
        </label>
        <small>{text.length} / 6000</small>
      </div>
      {error && <p role="alert">{error}</p>}
      <p>
        Queuing writes a new local Fielddesk file. You choose when to send its
        contents to Gemini. Copies leave the original request and receipt
        intact.
      </p>
      <div className="wb-row end">
        <button onClick={cancel}>Cancel</button>
        <button
          disabled={busy || !text.trim()}
          className="primary"
          onClick={() => submit({ project, text })}
        >
          Queue request <ArrowRight />
        </button>
      </div>
    </section>
  );
}
