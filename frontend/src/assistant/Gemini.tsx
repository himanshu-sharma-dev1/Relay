import { useRef, useState } from "react";
import {
  X,
  ExternalLink,
  KeyRound,
  Check,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import { api } from "../api";
import { useInvestigation } from "./useInvestigation";

export default function Gemini({ personal }: { personal: boolean }) {
  const { catalog, refresh, plan, write } = useInvestigation();
  const modal = useRef<HTMLDialogElement>(null);
  const [error, fail] = useState(""),
    [busy, mark] = useState(false),
    [saved, complete] = useState("");
  async function save(form: HTMLFormElement) {
    if (busy || !personal || !write) return;
    mark(true);
    fail("");
    const input = form.elements.namedItem("gemini") as HTMLInputElement;
    const key = input.value.trim();
    form.reset();
    try {
      const result = await api<{ model: string }>("assistant/gemini", { key });
      refresh();
      plan("hosted");
      complete(result.model);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Unable to validate the key.");
    } finally {
      mark(false);
    }
  }
  return (
    <>
      <button
        className="provider-button"
        onClick={() => {
          complete("");
          fail("");
          modal.current?.showModal();
        }}
      >
        <KeyRound />
        {catalog?.available ? "Gemini settings" : "Set up Gemini"}
      </button>
      <dialog
        ref={modal}
        className="key-modal"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => modal.current?.querySelector("form")?.reset()}
      >
        <div className="between">
          <h2>Gemini setup</h2>
          <button
            disabled={busy}
            aria-label="Close Gemini settings"
            className="plain"
            onClick={() => modal.current?.close()}
          >
            <X />
          </button>
        </div>
        {saved ? (
          <div role="status" className="gemini-ready">
            <Check />
            <b>Gemini validated</b>
            <p>
              {saved} returned a valid diagnostic question. Hosted planning is
              enabled for the next investigation.
            </p>
          </div>
        ) : (
          <>
            <p>
              Relay sends a short synthetic case to Google to test your key.
              During investigations, the planner sees task types, counts,
              allowed checks and status flags. It cannot change your records.
            </p>
            {personal && write ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save(e.currentTarget);
                }}
              >
                <label>
                  Gemini API key
                  <input
                    name="gemini"
                    aria-label="Gemini API key"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={512}
                    placeholder="Paste a new key"
                    required
                  />
                </label>
                <small>
                  <ShieldCheck />A successful check replaces the key in your
                  private, owner-only profile on this Mac. The sandbox has
                  separate settings.
                </small>
                {error && <p role="alert">{error}</p>}
                <button className="primary" disabled={busy}>
                  {busy ? <LoaderCircle className="spin" /> : <KeyRound />}Test
                  and save
                </button>
              </form>
            ) : (
              <div className="key-guidance">
                <b>For the shared console</b>
                <p>
                  Run this from the Relay checkout. Enter your key at the hidden
                  prompt and restart the console after validation.
                </p>
                <code>.venv/bin/python manage.py configure_gemini --save</code>
                <p>
                  For the private build monitor, open Relay Live.command and use
                  Gemini setup inside Agent lab.
                </p>
              </div>
            )}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
            >
              Google AI Studio <ExternalLink />
            </a>
          </>
        )}
      </dialog>
    </>
  );
}
