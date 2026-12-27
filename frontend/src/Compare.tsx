import { useRef, useState, type FormEvent } from "react";
import {
  Check,
  FileSpreadsheet,
  X,
  Trash2,
  ArrowRight,
  UploadCloud,
  ShieldCheck,
} from "lucide-react";
import { api, title } from "./api";
import { parse, prepare, ready, type Sheet, type Source } from "./csv";

function FileInput({
  kind,
  sheet,
  change,
  error,
}: {
  kind: Source;
  sheet?: Sheet;
  change: (sheet?: Sheet) => void;
  error: (v: string) => void;
}) {
  const request = useRef(0);
  const source = kind === "source";
  const label = source ? "Enquiries" : "CRM jobs";
  const valid = ready(sheet);
  async function read(file?: File) {
    const id = ++request.current;
    error("");
    change();
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw Error("Choose a CSV under 2 MB.");
      const content = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      if (request.current === id) change(parse(kind, file.name, content));
    } catch (e) {
      if (request.current === id)
        error(e instanceof TypeError ? "Use UTF-8 CSV files." : String(e));
    }
  }
  return (
    <section className="file-block">
      <div className="between">
        <h3>{label}</h3>
        <a
          href={"/static/" + (source ? "enquiries" : "jobs") + ".csv"}
          download
        >
          Template ↓
        </a>
      </div>
      <label className="pick">
        {valid ? <Check /> : <UploadCloud />}
        <span>
          {sheet ? sheet.name : "Choose CSV"}
          <small>
            {sheet
              ? sheet.rows.length +
                " rows · " +
                sheet.headers.length +
                " columns"
              : "Up to " + (source ? 200 : 500) + " rows"}
          </small>
        </span>
        <input
          aria-label={label + " CSV"}
          type="file"
          accept=".csv,text/csv"
          name={kind}
          onChange={(e) => read(e.target.files?.[0])}
        />
      </label>
      {sheet && (
        <details open={!valid || undefined}>
          <summary>
            {valid ? "Review column mapping" : "Map required columns"}
          </summary>
          {sheet.fields.map((field, j) => (
            <label key={field} className="mapping">
              {title(field)}
              <ArrowRight />
              <select
                aria-label={label + " " + field}
                value={sheet.mapping[j]}
                onChange={(e) =>
                  change({
                    ...sheet,
                    mapping: sheet.mapping.map((n, i) =>
                      i === j ? Number(e.target.value) : n,
                    ),
                  })
                }
              >
                <option value="-1">Select column</option>
                {sheet.headers.map((h, i) => (
                  <option key={i} value={i}>
                    {i + 1} · {h || "Unnamed"}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </details>
      )}
    </section>
  );
}

function analyze(source?: Sheet, crm?: Sheet) {
  if (!ready(source) || !ready(crm)) return {};
  try {
    return { preview: prepare(source, crm) };
  } catch (e) {
    return { problem: String(e) };
  }
}
export default function Compare({
  snapshot,
  changed,
}: {
  snapshot: boolean;
  changed: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState<Sheet>(),
    [crm, setCRM] = useState<Sheet>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const { preview, problem } = analyze(source, crm);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (!snapshot && !preview)
        throw Error("Check both exports and select all required columns.");
      const body = snapshot
        ? { discard: true }
        : {
            source: preview?.source,
            crm: preview?.crm,
            asOf: new Date(String(values.get("asOf"))).toISOString(),
            complete: values.has("complete"),
          };
      if (new Blob([JSON.stringify(body)]).size > 131072)
        throw Error("Use smaller exports.");
      await api("import", body);
      dialog.current?.close();
      await changed();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to compare these exports.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        onClick={() => {
          setError("");
          dialog.current?.showModal();
        }}
      >
        {snapshot ? (
          <>
            <Trash2 />
            Remove import
          </>
        ) : (
          <>
            <FileSpreadsheet />
            Compare CSVs
          </>
        )}
      </button>
      <dialog
        className={snapshot ? "" : "compare"}
        ref={dialog}
        aria-labelledby="compare-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form onSubmit={submit}>
          <div className="between">
            <h2 id="compare-title">
              {snapshot ? "Remove this import?" : "Compare two exports"}
            </h2>
            <button
              type="button"
              className="icon"
              disabled={busy}
              onClick={() => dialog.current?.close()}
              aria-label="Close"
            >
              <X />
            </button>
          </div>
          {snapshot ? (
            <p>
              This deletes the imported records and their investigation history
              from Relay. Your original files and demo cases stay intact.
            </p>
          ) : (
            <>
              <p>
                Match enquiries to CRM jobs by ID. Check the column mapping
                before you compare.
              </p>
              <div className="file-grid">
                <FileInput
                  kind="source"
                  sheet={source}
                  change={(v) => {
                    setSource(v);
                    setError("");
                  }}
                  error={setError}
                />
                <FileInput
                  kind="crm"
                  sheet={crm}
                  change={(v) => {
                    setCRM(v);
                    setError("");
                  }}
                  error={setError}
                />
              </div>
              <p className="privacy">
                <ShieldCheck />
                Only mapped fields reach Relay. Owner names become assignment
                flags. The comparison stays in the local database until removed.
              </p>
              {preview && (
                <div className="preview">
                  <strong>
                    {preview.matched} of {source?.rows.length} enquiries have
                    matching jobs
                  </strong>
                  {!!preview.unrelated && (
                    <label className="inline">
                      <input type="checkbox" required />
                      Exclude {preview.unrelated} CRM rows outside these
                      enquiries.
                    </label>
                  )}
                </div>
              )}
              <label>
                CRM export time · local time
                <input type="datetime-local" required name="asOf" />
              </label>
              <label key={source?.name + "|" + crm?.name} className="inline">
                <input type="checkbox" name="complete" required />
                The CRM export covers all listed enquiries at this time.
              </label>
            </>
          )}
          {(problem || error) && <p role="alert">{problem || error}</p>}
          <button
            className="primary"
            disabled={busy || (!snapshot && !preview)}
          >
            {busy
              ? "Working…"
              : snapshot
                ? "Delete and return to demo"
                : "Run comparison"}
          </button>
        </form>
      </dialog>
    </>
  );
}
