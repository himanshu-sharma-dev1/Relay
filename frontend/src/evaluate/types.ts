import type { Kind, Revision } from "../workbench/shared";
import type { Run } from "../projects/types";
import type { Budget } from "../observe/metrics";
export type Case = {
  source_run?: number;
  policy?: import("../examples/contract").Kind;
  group?: string;
  tools?: string[];
  max_ms?: number;
  max_microusd?: number;
  name: string;
  key: string;
  text: string;
  expect: Record<string, string | number | null>;
  passed: boolean;
  contains: string;
  excludes?: string;
  reference?: string;
};
export type Dataset = {
  id: number;
  name: string;
  project: Kind;
  cases: Case[];
  created: string;
};
export type Collection = { datasets: Dataset[] };
export type Preview = {
  signature: string;
  calls: number;
  contexts: object[];
  budget: Budget;
  versions: Revision[];
};
export type Cell = {
  reused?: boolean;
  run: Run | null;
  matched: boolean;
  tests: Record<string, boolean>;
};
export type Entry = {
  id: number;
  dataset: number;
  rescored_from?: number | null;
  name: string;
  done: number;
  steps: number;
  matched: number;
  regressions: number;
  improvements: number;
  complete: boolean;
  created: string;
};
export type Trial = Entry & {
  optimization?: { source: number; stage: "validation" | "holdout" };
  cases: Case[];
  versions: Revision[];
  cells: Cell[];
  project: Kind;
};
export type History = { history: Entry[]; budget: Budget };
export const versionName = (rev: Revision) => rev.name + " · v" + rev.version;
