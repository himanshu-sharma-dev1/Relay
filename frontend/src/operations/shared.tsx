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
  const [data, setData] = useState<T>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    api<T>(url, undefined, ctrl.signal)
      .then((d) => {
        if (!ctrl.signal.aborted) {
          setData(d);
          setError("");
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e.message);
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
  return { data, error, busy, post };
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
        {error && <p role="alert">{error}</p>}
        {loading && !error ? (
          <div className="empty">
            <LoaderCircle className="spin" />
            Loading…
          </div>
        ) : (
          children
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
