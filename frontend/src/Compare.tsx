import { useRef, useState, type FormEvent } from "react";
import { FileSpreadsheet, X, Trash2 } from "lucide-react";
import { api } from "./api";

export default function Compare({
  snapshot,
  changed,
}: {
  snapshot: boolean;
  changed: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const read = async (key: string) => {
        const file = values.get(key) as File;
        if (file.size > 60000) throw Error("Use files under 60 KB each.");
        return file.text();
      };
      const body = snapshot
        ? { discard: true }
        : {
            source: await read("source"),
            crm: await read("crm"),
            asOf: new Date(String(values.get("asOf"))).toISOString(),
            complete: values.has("complete"),
          };
      if (new Blob([JSON.stringify(body)]).size > 131072)
        throw Error("Use smaller exports.");
      await api("import", body);
      dialog.current?.close();
      await changed();
    } catch (err) {
      setError(String(err));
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
                Match enquiries to CRM jobs by ID at a single point in time.
                Relay stores the comparison in its local database until you
                remove it. Use IDs in place of names.
              </p>
              <label>
                Enquiries · up to 200 rows
                <input type="file" accept=".csv" required name="source" />
              </label>
              <a href="/static/enquiries.csv" download>
                Download enquiry template
              </a>
              <label>
                CRM jobs · up to 500 rows
                <input type="file" accept=".csv" required name="crm" />
              </label>
              <a href="/static/jobs.csv" download>
                Download jobs template
              </a>
              <label>
                CRM export time · local time
                <input type="datetime-local" required name="asOf" />
              </label>
              <label className="inline">
                <input type="checkbox" name="complete" required />
                The CRM export covers all listed enquiries at this time.
              </label>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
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
