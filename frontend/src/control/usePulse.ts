import { useEffect, useState, useRef } from "react";
import { api } from "../api";
import type { Desk } from "../useInbox";
import type { Pulse } from "./model";

export function usePulse(desk: Desk) {
  const [data, set] = useState<Pulse>(),
    [error, fail] = useState(""),
    [sync, enable] = useState(true);
  const [generating, setGenerating] = useState(false),
    [notice, say] = useState("");
  const [generation, update] = useState(0);
  const last = useRef<string>("");
  const active = useRef(desk);
  active.current = desk;
  const alive = useRef(false),
    request = useRef<{ key: string; token: string } | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    let timer: number | undefined;
    async function fetchData() {
      try {
        if ((!document.hidden || !last.current) && !generating) {
          const next = await api<Pulse>("pulse", undefined, ctrl.signal);
          if (!ctrl.signal.aborted) {
            set(next);
            fail("");
            const signature = [
              next.total,
              next.checks,
              next.recorded,
              next.open,
              next.critical,
            ].join("/");
            const changed = last.current && last.current !== signature;
            last.current = signature;
            if (changed && !active.current.loading && !generating)
              await active.current.load();
          }
        }
      } catch (e) {
        if (!ctrl.signal.aborted)
          fail(e instanceof Error ? e.message : "Could not update the feed.");
      } finally {
        if (sync && !ctrl.signal.aborted)
          timer = window.setTimeout(fetchData, 8000);
      }
    }
    fetchData();
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [sync, desk.version, generation, generating]);
  async function inject(pattern: string, count: number) {
    if (generating) return;
    setGenerating(true);
    say("");
    fail("");
    const key = pattern + "-" + count;
    if (request.current?.key !== key)
      request.current = { key, token: crypto.randomUUID() };
    try {
      const response = await api<{ created: number }>("pulse", {
        count,
        pattern,
        token: request.current.token,
      });
      request.current = null;
      if (!alive.current) return;
      await desk.load();
      say(
        response.created
          ? response.created + " synthetic handoffs added."
          : "This batch is already in the workspace.",
      );
      return true;
    } catch (e) {
      fail(
        e instanceof Error ? e.message : "Could not run this traffic batch.",
      );
    } finally {
      setGenerating(false);
    }
  }
  return {
    data,
    error,
    sync,
    enable,
    inject,
    generating,
    notice,
    say,
    refresh: () => update((i) => i + 1),
  };
}
