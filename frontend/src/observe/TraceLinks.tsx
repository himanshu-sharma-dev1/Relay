import { ArrowUpRight } from "lucide-react";
import type { Screen } from "../api";
import type { PageProps } from "../operations/shared";
import type { Reviewed, Relations } from "./metrics";

type Props = PageProps & { run: Reviewed; links?: Relations };

export default function TraceLinks({ desk, run, links = {} }: Props) {
  const targets: [Screen, string | number, string][] = [];
  if (links.thread)
    targets.push(["chat", "thread-" + links.thread, "Chat #" + links.thread]);
  if (links.request)
    targets.push(["fielddesk", links.request, "Fielddesk · " + links.request]);
  if (links.delivery)
    targets.push([
      "approvals",
      "return-" + links.delivery,
      "App return #" + links.delivery,
    ]);
  if (links.invocation)
    targets.push([
      "developer",
      "invocation-" + links.invocation,
      "API request #" + links.invocation,
    ]);
  if (links.workflow)
    targets.push([
      "flows",
      "work-" + links.workflow,
      "Workflow run #" + links.workflow,
    ]);
  if (links.pipeline)
    targets.push([
      "pipelines",
      links.pipeline,
      "Pipeline run #" + links.pipeline,
    ]);
  if (links.experiment)
    targets.push([
      "experiments",
      links.experiment,
      "Experiment #" + links.experiment,
    ]);
  if (links.dataset)
    targets.push(["datasets", links.dataset, "Dataset #" + links.dataset]);
  if (run.agent)
    targets.push([
      "agents",
      "revision-" + run.agent.id,
      "Agent v" + run.agent.version,
    ]);
  if (run.project !== "assistant")
    targets.push([
      "projects",
      run.project + "-" + run.id + "-Observe",
      "Project result",
    ]);
  if (!targets.length) return null;
  return (
    <nav className="ob-links" aria-label="Related records">
      <small>Run #{run.id}</small>
      {targets.map(([screen, target, title]) => (
        <button key={screen} onClick={() => desk.jump(screen, target)}>
          {title}
          <ArrowUpRight />
        </button>
      ))}
    </nav>
  );
}
