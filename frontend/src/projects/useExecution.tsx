import { useState } from "react";
import { Check, LoaderCircle, CircleAlert } from "lucide-react";
import { request } from "../api";
import type { Desk } from "../useInbox";
import type { Step, Run } from "./types";

type Event = Step & { state: "started" | "complete" };
async function receive(body: object, progress: (e: Event) => void) {
  const response = await request("projects", { ...body, op: "stream" });
  const reader = response.body
    ?.pipeThrough(new TextDecoderStream())
    .getReader();
  if (!reader) throw Error("Your browser cannot stream this run.");
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done)
      throw Error("Lost the run stream. Check Trace explorer before retrying.");
    const lines = (buffer + value).split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line);
      if (event.run) return event.run as Run;
      if (event.state) progress(event);
      else throw Error(event.error || "Unexpected run response.");
    }
  }
}
export function useExecution(desk: Desk) {
  const [busy, setBusy] = useState(false),
    [events, setEvents] = useState<Event[]>([]),
    [error, setError] = useState("");
  async function invoke(body: object) {
    setBusy(true);
    setError("");
    setEvents([]);
    try {
      const run = await receive(body, (event) =>
        setEvents((prev) => [
          ...prev.filter((e) => e.label !== event.label),
          event,
        ]),
      );
      await desk.load();
      return run;
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to finish the run.",
      );
    } finally {
      setBusy(false);
    }
  }
  return { invoke, busy, events, error, clear: () => setError("") };
}
export function Progress({
  stream,
}: {
  stream: ReturnType<typeof useExecution>;
}) {
  if (stream.error)
    return (
      <div role="alert">
        {stream.error} <button onClick={stream.clear}>Dismiss</button>
      </div>
    );
  if (!stream.busy) return null;
  return (
    <div className="live-stages" role="status">
      <strong>Live run</strong>
      {!stream.events.length && <span>Reading input…</span>}
      {stream.events.map((e) => (
        <span key={e.label}>
          {e.state === "started" ? (
            <LoaderCircle className="spin" />
          ) : e.error ? (
            <CircleAlert />
          ) : (
            <Check />
          )}
          {e.label}
          {e.state === "complete" && <code>{e.ms.toFixed(0)} ms</code>}
        </span>
      ))}
    </div>
  );
}
