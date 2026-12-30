import {
  Activity,
  ArrowUpRight,
  MessagesSquare,
  PlugZap,
  ShieldCheck,
} from "lucide-react";
import type { PageProps } from "../operations/shared";
import type { WorkspaceSnapshot } from "./snapshot";

export default function Resume({
  desk,
  data,
}: PageProps & { data: WorkspaceSnapshot }) {
  const { walkthrough, receipt, totals: t } = data;
  const thread = walkthrough.thread;
  if (!thread && !receipt && !t.invocations && !t.traces) return null;
  return (
    <section className="aw-resume" aria-label="Workspace shortcuts">
      <button
        onClick={() =>
          thread ? desk.jump("chat", "thread-" + thread) : desk.go("chat")
        }
      >
        <MessagesSquare />
        <span>
          <b>{thread ? "Resume chat" : "Start a chat"}</b>
          <small>
            {thread
              ? "Conversation #" + thread
              : t.published +
                (t.published === 1 ? " published agent" : " published agents")}
          </small>
        </span>
        <ArrowUpRight />
      </button>
      <button
        onClick={() =>
          receipt ? desk.jump("fielddesk", receipt) : desk.go("fielddesk")
        }
      >
        <ShieldCheck />
        <span>
          <b>{receipt ? "View receipt" : "Review queue"}</b>
          <small>
            {receipt ? "Verified · " + receipt : t.queued + " requests"}
          </small>
        </span>
        <ArrowUpRight />
      </button>
      <button
        onClick={() =>
          desk.jump("developer", t.invocations ? "requests" : "connect")
        }
      >
        <PlugZap />
        <span>
          <b>
            {t.invocations
              ? t.invocations +
                (t.invocations === 1 ? " API request" : " API requests")
              : "Connect an app"}
          </b>
          <small>
            {t.clients ? t.clients + " active keys" : "No active keys"}
          </small>
        </span>
        <ArrowUpRight />
      </button>
      <button
        onClick={() => desk.jump("developer", t.traces ? "spans" : "guide")}
      >
        <Activity />
        <span>
          <b>
            {t.traces
              ? t.traces + (t.traces === 1 ? " app trace" : " app traces")
              : "Send a trace"}
          </b>
          <small>{t.traces ? "Inspect spans" : "Integration guide"}</small>
        </span>
        <ArrowUpRight />
      </button>
    </section>
  );
}
