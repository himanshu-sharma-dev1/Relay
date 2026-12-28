import type { Revision } from "../workbench/shared";
import type { Budget } from "../observe/metrics";
import type { Run } from "../projects/types";
export const states = {
  ready: "Ready",
  review: "Waiting for review",
  complete: "Complete",
  cancelled: "Cancelled",
  condition: "Condition unmet",
  blocked: "Checks failed",
  rejected: "Rejected",
};
export type State = keyof typeof states;
export type Rule = {
  revision: number;
  gate: string;
  equals: string;
  review: boolean;
};
export type Stage = Rule & {
  agent: string;
  version: number;
  project: string;
  judge: boolean;
};
export type Pipeline = {
  id: number;
  name: string;
  steps: Stage[];
  created: string;
};
export type Entry = {
  id: number;
  name: string;
  pipeline: number;
  created: string;
  state: State;
  done: number;
  total: number;
  version: number;
};
export type Session = Entry & {
  text: string;
  runs: Run[];
  steps: Stage[];
  events: { action: string; step: number; state: State; at: string }[];
};
export type Library = {
  pipelines: Pipeline[];
  history: Entry[];
  budget: Budget;
};
export type Preview = {
  signature: string;
  versions: Revision[];
  contexts: object[];
  calls: number;
  budget: Budget;
};
export const label = (v: Stage) => v.agent + " · v" + v.version;
export const calls = (steps: Stage[]) =>
  steps.reduce((v, s) => v + 1 + Number(s.judge), 0);
