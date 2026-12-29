import { useState } from "react";
import { GitCommitHorizontal, GitBranch, ChevronRight } from "lucide-react";
import type { Item, Build } from "./contract";

function Summary({ build }: { build: Build }) {
  return (
    <div className="ex-build">
      <div className="ex-row">
        <b>
          #{build.number} · attempt {build.attempt}
        </b>
        <em data-outcome={build.result}>{build.result}</em>
      </div>
      <small>
        {build.repo} · {build.workflow}{" "}
        {build.sample
          ? "· Sample"
          : build.repo === "Local monitor"
            ? "· Imported"
            : "· Public"}
      </small>
      <div className="ex-row">
        <code>
          <GitBranch />
          {build.branch}
        </code>
        <code>
          <GitCommitHorizontal />
          {build.sha.slice(0, 12)}
        </code>
      </div>
      {build.jobs.map((job, i) => (
        <div className="ex-jobs" key={i}>
          <div className="ex-row">
            <strong>
              {i + 1}. {job.name}
            </strong>
            <em data-outcome={job.result}>{job.result}</em>
          </div>
          {job.steps.map((step, n) => (
            <div className="ex-row" key={n}>
              <span>
                <ChevronRight />
                {n + 1}. {step.name}
              </span>
              <em data-outcome={step.result}>{step.result}</em>
            </div>
          ))}
          {!job.steps.length && <p>No step evidence in this job.</p>}
        </div>
      ))}
      {!build.jobs.length && (
        <p className="ex-hold">
          No jobs in this observation. The diagnosis must withhold a specific
          failed step.
        </p>
      )}
    </div>
  );
}
export default function BuildEvidence({
  item,
  items,
}: {
  item: Item;
  items: Item[];
}) {
  const [id, choose] = useState("");
  const others = items.filter(
    (x) => x.id !== item.id && x.meta.repo === item.meta.repo,
  );
  const other = others.find((x) => x.id === id);
  return (
    <>
      <Summary build={item.meta} />
      {others.length > 0 && (
        <label>
          Compare another attempt
          <select value={id} onChange={(e) => choose(e.currentTarget.value)}>
            <option value="">Choose an attempt</option>
            {others.map((r) => (
              <option key={r.id} value={r.id}>
                #{r.meta.number}.{r.meta.attempt} · {r.meta.result} ·{" "}
                {r.meta.sha.slice(0, 7)}
              </option>
            ))}
          </select>
        </label>
      )}
      {other && (
        <>
          <small>
            {other.meta.sha === item.meta.sha
              ? "Same commit"
              : "Different commit"}{" "}
            · separate observation
          </small>
          <Summary build={other.meta} />
        </>
      )}
      <details>
        <summary>What Relay receives</summary>
        <p>
          Only outcomes and numbered failed steps. Repository, branch, commit,
          step names and logs stay here.
        </p>
        <pre>{JSON.stringify(JSON.parse(item.text), null, 2)}</pre>
      </details>
    </>
  );
}
