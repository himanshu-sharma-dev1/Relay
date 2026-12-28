import { useState, type CSSProperties } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  Cable,
  Check,
  ChevronRight,
  CircleCheck,
  CircleAlert,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  GitFork,
  Globe,
  Grid2X2,
  LoaderCircle,
  LockKeyhole,
  Plug,
  Route,
  Sparkles,
  Table2,
  Webhook,
} from "lucide-react";
import { clock, title } from "../api";
import { Page, useData, SearchBox, type PageProps } from "../operations/shared";
import "./plugins.css";

type Entry = {
  key: string;
  name: string;
  category: string;
  state: string;
  fields: string[];
  description: string;
  steps: string[];
  action: string;
};
type Registry = {
  entries: Entry[];
  cases: { id: number; external_id: string }[];
  action: string;
  invalid: boolean;
};
type Result = {
  at: string;
  items: {
    name: string;
    status: string;
    ms: number;
    records?: number | null;
  }[];
};
const icons: Record<string, [typeof Boxes, string]> = {
  hubspot: [Route, "#ff8757"],
  sheets: [FileSpreadsheet, "#55d69e"],
  airtable: [Grid2X2, "#ffce60"],
  github: [GitFork, "#b6c6e0"],
  postgres: [Database, "#82bfff"],
  http: [Globe, "#82d9f0"],
  plugin: [Boxes, "#c6a6ff"],
  webhook: [Webhook, "#90a5ff"],
  csv: [Table2, "#98d776"],
  n8n: [Cable, "#ff7986"],
  gemini: [Sparkles, "#99a7ff"],
  compatible: [Plug, "#77deca"],
};
function Glyph({ entry }: { entry: Entry }) {
  const [Icon, color] = icons[entry.key];
  return (
    <span className="plugin-mark" style={{ "--hue": color } as CSSProperties}>
      <Icon />
    </span>
  );
}
function Mode({ entry }: { entry: Entry }) {
  return (
    <span className={"plugin-status " + entry.state}>{title(entry.state)}</span>
  );
}
function Settings({ entry, desk }: { entry: Entry } & PageProps) {
  const [copy, copied] = useState("");
  const template = entry.fields.map((key) => key + "=").join("\n");
  return (
    <>
      <h3>Set up {entry.name}</h3>
      <ol className="plugin-steps">
        {entry.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <div className="env-keys">
        <div className="between">
          <span>
            <LockKeyhole /> Server settings
          </span>
          <button
            className="plain"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(template);
                copied("Copied");
              } catch {
                copied("Select keys below");
              }
            }}
          >
            {copy === "Copied" ? <Check /> : <Copy />}
            {copy || "Copy template"}
          </button>
        </div>
        <pre>{template}</pre>
      </div>
      <div className="toolbar">
        {["plugin", "n8n"].includes(entry.key) && (
          <a
            className="plugin-file"
            href={"/api/v1/plugins/examples/" + entry.key}
            download
          >
            <Download />
            {entry.key === "plugin"
              ? "Download example reader"
              : "Download workflow"}
          </a>
        )}
        {entry.key === "n8n" && entry.state === "enabled" && (
          <button onClick={() => desk.go("connections")}>
            Run a handoff <ArrowUpRight />
          </button>
        )}
        {entry.category === "Investigation" && (
          <button onClick={() => desk.go("inbox", { status: "review" })}>
            Investigate a case <ArrowUpRight />
          </button>
        )}
      </div>
    </>
  );
}
export default function Plugins({ desk }: PageProps) {
  const { data, error, busy, post } = useData<Registry>("plugins", desk);
  const [query, search] = useState(""),
    [category, filter] = useState(""),
    [key, pick] = useState(""),
    [id, choose] = useState("");
  const [result, report] = useState<Result>();
  const entries = data?.entries ?? [];
  const visible = entries
    .filter(
      (e) =>
        (category === "active"
          ? e.state !== "available"
          : !category || e.category === category) &&
        (e.name + " " + e.description)
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(a.state === "available") - Number(b.state === "available"),
    );
  const entry =
    visible.find((e) => e.key === key) ??
    visible.find((e) => e.action) ??
    visible[0];
  const configured = entries.filter((e) =>
    ["enabled", "configured"].includes(e.state),
  ).length;
  const reset = () => {
    pick("");
    report(undefined);
    choose("");
  };
  function select(k: string) {
    reset();
    pick(k);
  }
  const cases = data?.cases ?? [];
  async function check() {
    report(undefined);
    const response = await post<Result>(
      { operation: entry.action, id: Number(id || cases[0]?.id) },
      false,
    );
    if (response) report(response);
  }
  return (
    <Page
      desk={desk}
      title="Plugin library"
      subtitle={
        data &&
        [
          entries.length,
          "integrations ·",
          configured,
          "enabled or configured in this workspace",
        ].join(" ")
      }
      error={error}
      loading={!data}
      tools={
        <button onClick={() => desk.go("connections")}>
          <Activity />
          Connection history
        </button>
      }
    >
      {data?.invalid && (
        <p role="alert">
          The installed reader could not load. Check its module path, SDK
          version and source mapping on the server.
        </p>
      )}
      <div className={"plugin-area" + (key ? " chosen" : "")}>
        <div className="registry">
          <div className="toolbar">
            <SearchBox
              value={query}
              set={(s) => {
                reset();
                search(s);
              }}
              placeholder="Search plugins"
            />
            <select
              value={category}
              aria-label="Plugin category"
              onChange={(e) => {
                reset();
                filter(e.target.value);
              }}
            >
              <option value="">All plugins</option>
              <option value="active">Configured</option>
              {Array.from(new Set(entries.map((e) => e.category))).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="catalog-list">
            {visible.map((item) => (
              <button
                key={item.key}
                className="catalog-entry"
                aria-label={item.name}
                aria-pressed={entry.key === item.key}
                onClick={() => select(item.key)}
              >
                <Glyph entry={item} />
                <span>
                  <strong>{item.name}</strong>
                  <small>{item.category}</small>
                </span>
                {item.state !== "available" && <Mode entry={item} />}
                <ChevronRight />
              </button>
            ))}
          </div>
          {!visible.length && (
            <div className="panel">
              <p>No matching plugins.</p>
              <button
                onClick={() => {
                  reset();
                  filter("");
                  search("");
                }}
              >
                Clear search
              </button>
            </div>
          )}
        </div>
        {entry && (
          <section className="plugin-detail panel" key={entry.key}>
            <button className="plugin-back plain" onClick={reset}>
              <ArrowLeft />
              All plugins
            </button>
            <div className="plugin-banner">
              <div className="between">
                <Glyph entry={entry} />
                <Mode entry={entry} />
              </div>
              <small>
                {entry.category} /{" "}
                {entry.key === "plugin"
                  ? "SDK v1"
                  : entry.category === "Destination"
                    ? "Read only"
                    : entry.key === "n8n"
                      ? "Local lab"
                      : "Integration"}
              </small>
              <h2>{entry.name}</h2>
              <p>{entry.description}</p>
            </div>
            {entry.action && (
              <div className="plugin-check">
                <div className="between">
                  <h3>
                    {entry.action === "lab" ? "Local services" : "Test a read"}
                  </h3>
                  {result && <small>{clock(result.at)}</small>}
                </div>
                {entry.action === "probe" && (
                  <>
                    <p>
                      Only the check result is logged. The case stays unchanged.
                    </p>
                    <select
                      aria-label="Enquiry to probe"
                      value={id || cases[0]?.id || ""}
                      onChange={(e) => {
                        choose(e.target.value);
                        report(undefined);
                      }}
                    >
                      {!cases.length ? (
                        <option value="">Waiting for an enquiry</option>
                      ) : (
                        cases.map((c) => (
                          <option value={c.id} key={c.id}>
                            {c.external_id}
                          </option>
                        ))
                      )}
                    </select>
                  </>
                )}
                {result && (
                  <div role="status">
                    {result.items.map((i) => (
                      <div className="probe-row" key={i.name}>
                        {["reachable", "complete"].includes(i.status) ? (
                          <CircleCheck />
                        ) : (
                          <CircleAlert className="warning" />
                        )}
                        <b>{i.name}</b>
                        <span>
                          {title(i.status)}
                          {i.records != null
                            ? " · " + i.records + " records"
                            : ""}
                        </span>
                        <code>{i.ms} ms</code>
                      </div>
                    ))}
                  </div>
                )}
                <button
                  className="primary"
                  disabled={busy || (entry.action === "probe" && !cases.length)}
                  onClick={check}
                >
                  {busy ? <LoaderCircle className="spin" /> : <Activity />}
                  {entry.action === "lab"
                    ? "Check services"
                    : "Probe destination"}
                </button>
              </div>
            )}
            <Settings entry={entry} desk={desk} />
          </section>
        )}
      </div>
    </Page>
  );
}
