import { useEffect, useState, type ReactNode } from "react";
import { LoaderCircle, ArrowUpRight, Search } from "lucide-react";
import { api, type Row } from "../api";
import type { Desk } from "../useInbox";

export type PageProps = { desk: Desk };
export type Card = Row & {
  version: number;
  phase: string;
  priority: string;
  opened: string;
  due: string | null;
  tag: string;
  snoozedUntil: string | null;
  acknowledged: string | null;
  overdue: boolean;
  rule: number | null;
};
export type BoardData = {
  items: Card[];
  total: number;
  operators: string[];
  serverTime: string;
};
export function useData<T>(url: string, desk: Desk) {
  const [snapshot, update] = useState<{
      url: string;
      data?: T;
      error?: string;
      loading: boolean;
    }>(),
    [actionError, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const current = snapshot?.url === url ? snapshot : undefined;
  useEffect(() => {
    const ctrl = new AbortController();
    setError("");
    update((previous) => ({
      url,
      data: previous?.url === url ? previous.data : undefined,
      loading: true,
    }));
    api<T>(url, undefined, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) update({ url, data, loading: false });
      })
      .catch((e) => {
        if (!ctrl.signal.aborted)
          update((previous) => ({
            url,
            data: previous?.data,
            error: e.message,
            loading: false,
          }));
      });
    return () => ctrl.abort();
  }, [url, desk.version]);
  async function post<R>(body: object, refresh = true) {
    setError("");
    setBusy(true);
    try {
      const response = await api<R>(url, body);
      if (refresh) await desk.load();
      return response;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return {
    data: current?.data,
    error: actionError || current?.error || "",
    refreshing: !!current?.data && current.loading,
    busy,
    post,
  };
}

export function RequestState({
  title,
  error,
  retry,
}: {
  title: string;
  error?: string;
  retry: () => void;
}) {
  if (error)
    return (
      <div className="request-state" role="alert">
        <span>{error}</span>
        <button onClick={retry}>Try again</button>
      </div>
    );
  return (
    <div className="request-state" role="status" aria-busy="true">
      <LoaderCircle className="spin" /> Loading {title}…
    </div>
  );
}
export function Page({
  desk,
  title,
  subtitle,
  children,
  tools,
  error,
  loading,
}: {
  desk: Desk;
  title: string;
  subtitle?: ReactNode;
  tools?: ReactNode;
  children: ReactNode;
  loading?: boolean;
  error?: string;
}) {
  return (
    <div className="workspace-page operations">
      <div className="bound">
        <div className="page-heading between">
          <div>
            <small>
              {desk.box?.workspace} /{" "}
              {desk.box?.role === "demo" || desk.box?.training
                ? "SANDBOX"
                : desk.box?.role === "snapshot"
                  ? "SNAPSHOT"
                  : "WORKSPACE"}
            </small>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {tools}
        </div>
        {loading ? (
          <RequestState title={title} error={error} retry={() => desk.load()} />
        ) : (
          <>
            {error && <p role="alert">{error}</p>}
            {children}
          </>
        )}
      </div>
    </div>
  );
}
export function SearchBox({
  value,
  set,
  placeholder,
}: {
  value: string;
  set: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="search">
      <Search />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );
}
export const mutable = (desk: Desk) =>
  desk.box && !["snapshot", "viewer"].includes(desk.box.role);
export function openCase(desk: Desk, key: string, id: number) {
  desk.go("inbox", { q: key });
  desk.open(id);
}
export function CaseLink({
  desk,
  id,
  reference,
}: {
  desk: Desk;
  id: number;
  reference: string;
}) {
  return (
    <button
      className="plain case-link"
      onClick={() => openCase(desk, reference, id)}
    >
      <code>{reference}</code>
      <ArrowUpRight />
    </button>
  );
}
export function csvDownload(name: string, rows: (string | number | null)[][]) {
  const quote = (v: string | number | null) => {
    const s = String(v ?? "");
    return (
      '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"'
    );
  };
  const blob = new Blob(
    [rows.map((row) => row.map(quote).join(",")).join("\r\n")],
    { type: "text/csv;charset=utf-8" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
