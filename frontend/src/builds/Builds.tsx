import { useRef, useState } from "react";
import {
  GitFork,
  Radio,
  RefreshCw,
  Plus,
  X,
  Download,
  LoaderCircle,
  GitBranch,
  Check,
  Activity,
  Clock3,
  ExternalLink,
} from "lucide-react";
import { stamp } from "../api";
import {
  type PageProps,
  csvDownload,
  mutable,
  SearchBox,
} from "../operations/shared";
import { AttemptList, History } from "./History";
import Inspector from "./Inspector";
import { failed, state, useBuilds, type Store } from "./data";
import "./builds.css";

function ChooseRepo({ store, close }: { store: Store; close: () => void }) {
  const { data, busy, error } = store;
  const [repo, input] = useState(data?.allowed[0] ?? "");
  if (!data) return null;
  return (
    <form
      className="connect-builds"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await store.perform("connect", { repo: repo.trim() })) close();
      }}
    >
      <div className="between">
        <h2>Connect GitHub Actions</h2>
        <button
          type="button"
          aria-label="Close repository picker"
          onClick={close}
          className="plain"
        >
          <X />
        </button>
      </div>
      <p>
        {data.managed
          ? "The server reads only the repositories approved for this workspace."
          : "Read the latest 50 workflow runs from a public GitHub repository. This makes a real request without a GitHub token."}
      </p>
      <label>
        Repository
        {data.managed ? (
          <select value={repo} onChange={(e) => input(e.target.value)}>
            {data.allowed.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        ) : (
          <input
            placeholder="owner/repository"
            maxLength={140}
            value={repo}
            autoComplete="off"
            onChange={(e) => input(e.target.value)}
          />
        )}
      </label>
      {!data.managed && (
        <div className="inline examples">
          <span>Try</span>
          {["astral-sh/ruff", "django/django", "n8n-io/n8n"].map((p) => (
            <button key={p} type="button" onClick={() => input(p)}>
              {p}
            </button>
          ))}
        </div>
      )}
      <div className="scope-list">
        <span>
          <Check />
          Workflow state, job names and timing
        </span>
        <span>
          <Check />
          Local reviews only
        </span>
        <span>
          <Check />
          No log, artifact or source downloads
        </span>
      </div>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={!!busy || !repo.trim()}>
        {busy ? <LoaderCircle className="spin" /> : <GitFork />}Fetch workflow
        runs
      </button>
    </form>
  );
}
export default function Builds({ desk }: PageProps) {
  const store = useBuilds(desk);
  const {
    data,
    current,
    select,
    perform,
    auto,
    watching,
    error,
    busy,
    detail,
  } = store;
  const [q, search] = useState(""),
    [branch, filter] = useState(""),
    [result, group] = useState("all"),
    [pinned, pin] = useState<number>();
  const modal = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const write = !!mutable(desk);
  const canConnect = write && ["demo", "manager"].includes(desk.box!.role);
  if (!data)
    return (
      <div className="empty">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={store.refresh}>Retry</button>
          </>
        ) : (
          <>
            <LoaderCircle className="spin" />
            Opening monitor…
          </>
        )}
      </div>
    );
  const watch = data.watch;
  const base = data.items.filter(
    (r) =>
      (!branch || r.branch === branch) &&
      [r.workflow, r.branch, r.sha, r.event, String(r.number)].some((v) =>
        v.toLowerCase().includes(q.trim().toLowerCase()),
      ),
  );
  const shown = base.filter((r) =>
    result === "all"
      ? true
      : result === "failed"
        ? failed(r)
        : result === "active"
          ? !r.conclusion
          : result === "reviewed"
            ? r.review !== "new"
            : r.conclusion === "success",
  );
  function reset() {
    search("");
    filter("");
    group("all");
    pin(undefined);
  }
  function connect() {
    store.fail("");
    modal.current?.showModal();
  }
  function pick(id: number) {
    select(id);
    requestAnimationFrame(() => {
      const target = panel.current;
      if (!target) return;
      target.scrollTop = 0;
      if (
        matchMedia("(max-width: 759px)").matches ||
        target.getBoundingClientRect().top > window.innerHeight * 0.58
      )
        target.scrollIntoView({ block: "start" });
    });
  }
  function download() {
    csvDownload("relay-builds", [
      [
        "repository",
        "run",
        "attempt",
        "workflow",
        "branch",
        "sha",
        "event",
        "state",
        "created",
        "updated",
        "runtime_seconds",
        "queued_seconds",
        "review",
      ],
      ...shown.map((i) => [
        watch?.repo ?? "",
        i.number,
        i.attempt,
        i.workflow,
        i.branch,
        i.sha,
        i.event,
        state(i),
        i.created,
        i.updated,
        i.duration,
        i.queue,
        i.review,
      ]),
    ]);
  }
  return (
    <div className="workspace-page build-page">
      <div className="build-bound">
        <div className="build-heading between">
          <div>
            <div className="build-kicker">
              <GitFork />
              GitHub Actions{" "}
              <span>
                {desk.box?.examples
                  ? "Sample repository"
                  : watch
                    ? watch.managed
                      ? "Private profile"
                      : "Public API"
                    : "Read-only integration"}
              </span>
            </div>
            <div className="repo-name">
              {watch ? (
                <select
                  aria-label="Monitored repository"
                  value={watch.id}
                  disabled={!!busy}
                  onChange={(e) => {
                    reset();
                    store.swap(Number(e.target.value));
                  }}
                >
                  {data.watches.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.repo}
                    </option>
                  ))}
                </select>
              ) : (
                <h2>Build monitor</h2>
              )}
              {canConnect && watch && (
                <button
                  className="plain"
                  aria-label="Connect repository"
                  onClick={connect}
                >
                  <Plus />
                </button>
              )}
            </div>
          </div>
          {watch && (
            <div className="build-buttons">
              {write && (
                <button
                  aria-pressed={auto}
                  onClick={() => watching(!auto)}
                  title={
                    desk.box?.examples
                      ? "Refresh sample data every two minutes while visible"
                      : "Read GitHub every two minutes while this tab is visible"
                  }
                >
                  <Radio />
                  {auto ? "Auto · 2 min" : "Auto sync"}
                </button>
              )}
              <button
                aria-label="Export builds"
                title="Export current results"
                onClick={download}
                disabled={!shown.length}
              >
                <Download />
              </button>
              {write && (
                <button
                  disabled={!!busy}
                  className="primary"
                  onClick={() => perform("sync")}
                >
                  <RefreshCw className={busy === "sync" ? "spin" : ""} />
                  Sync runs
                </button>
              )}
            </div>
          )}
        </div>
        {(error || watch?.error) && !modal.current?.open && (
          <p className="build-warning" role="alert">
            {error || watch?.error}{" "}
            {watch ? "Showing the last saved read." : ""}
          </p>
        )}
        {watch && (
          <div className="run-origin">
            <span>
              <Clock3 />
              Last sync {stamp(watch.synced)}
            </span>
            <span>
              {data.items.length} saved attempts · {watch.available}{" "}
              {desk.box?.examples
                ? "sample attempts"
                : "runs reported by GitHub"}
            </span>
          </div>
        )}
        {watch && data.items.length ? (
          <>
            <div className="build-filters">
              <SearchBox
                placeholder="Find run, branch or SHA"
                value={q}
                set={search}
              />
              <label>
                <GitBranch />
                <select
                  aria-label="Build branch"
                  value={branch}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="">All branches</option>
                  {[...new Set(data.items.map((i) => i.branch))]
                    .sort()
                    .map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                </select>
              </label>
            </div>
            {base.length > 0 && (
              <History
                items={base}
                selected={current?.id}
                open={(id) => {
                  group("all");
                  pick(id);
                }}
              />
            )}
            <div className="build-body">
              <div className="build-runs">
                <div className="run-tabs">
                  {[
                    ["all", "All runs"],
                    ["failed", "Failed"],
                    ["success", "Passed"],
                    ["active", "Active"],
                    ["reviewed", "Reviewed"],
                  ].map(([v, l]) => (
                    <button
                      key={v}
                      aria-pressed={result === v}
                      onClick={() => group(v)}
                    >
                      {l}
                      {v === "all" && <code>{base.length}</code>}
                    </button>
                  ))}
                </div>
                <AttemptList
                  rows={shown}
                  current={current?.id}
                  open={pick}
                  pin={pin}
                  pinned={pinned}
                />
                <small>
                  Pin an attempt to compare it with the selected run.
                </small>
              </div>
              <div ref={panel} className="run-side">
                {current && !shown.some((r) => r.id === current.id) && (
                  <button className="outside-run" onClick={reset}>
                    Selected run outside filter · Show all
                  </button>
                )}
                <Inspector
                  store={store}
                  sample={desk.box?.examples}
                  write={write}
                  pinned={data.items.find((r) => r.id === pinned)}
                  clear={() => pin(undefined)}
                />
                {detail?.reviewer && (
                  <span className="build-sr" role="status">
                    Saved review · {detail.review}
                  </span>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="connect-placeholder">
            <div className="ghost-job" aria-hidden="true">
              <GitFork />
              <i />
              <GitBranch />
              <i />
              <Activity />
              <i />
              <Check />
            </div>
            <h2>
              {watch ? "No workflows reported yet" : "Follow a real build"}
            </h2>
            <p>
              {watch
                ? "Sync after a workflow runs in this repository."
                : canConnect
                  ? "Track build times, find failing steps and compare reruns from GitHub Actions."
                  : "Ask a workspace manager to connect GitHub Actions."}
            </p>
            {canConnect && !watch && (
              <button className="primary" onClick={connect}>
                <Plus />
                Connect repository
              </button>
            )}
            {!data.managed && !watch && canConnect && (
              <small>
                Public repositories only. Private repositories use the signed-in
                profile.
              </small>
            )}
            {watch && watch.repo !== "training/parcel-console" && (
              <a
                href={"https://github.com/" + watch.repo + "/actions"}
                target="_blank"
                rel="noreferrer"
              >
                View GitHub Actions <ExternalLink />
              </a>
            )}
          </div>
        )}
      </div>
      <dialog
        ref={modal}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        {canConnect && (
          <ChooseRepo store={store} close={() => modal.current?.close()} />
        )}
      </dialog>
    </div>
  );
}
