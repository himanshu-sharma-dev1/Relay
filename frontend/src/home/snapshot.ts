import type { Budget } from "../observe/metrics";
import type { Entry as Pipeline } from "../pipelines/types";
import type { Entry } from "../evaluate/types";
import type { Run, Id } from "../projects/types";
import type { WalkTargets } from "./walks";

export type WorkspaceSnapshot = {
  walkthrough: WalkTargets;
  checked: string;
  configured: boolean;
  provider: string;
  budget: Budget;
  totals: Record<
    | "runs"
    | "agents"
    | "published"
    | "documents"
    | "pipelines"
    | "datasets"
    | "experiments"
    | "clients"
    | "invocations"
    | "traces"
    | "builds"
    | "inspected"
    | "queued"
    | "receipts"
    | "reviews"
    | "unreviewed",
    number
  >;
  runs: Run[];
  recent: Entry[];
  paths: Pipeline[];
  decisions: Pipeline[];
  requests: { state: string; project: Id; id: string }[];
  tasks: Record<string, number>;
  byTask: Record<string, { count: number; latest: number; passed: boolean }>;
  receipt?: string | null;
};
