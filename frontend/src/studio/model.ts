import type { Status } from "../api";

export type Job = {
  job_id: string;
  enquiry_id: string;
  branch: string;
  owner: string | null;
};
export type Scenario = {
  case_id: string;
  enquiry_id: string | null;
  branch: string;
  age_seconds: number;
  attempt: string;
  complete: boolean;
  fresh: boolean;
  expected: Status;
  jobs: Job[];
};
export type Pack = {
  schema_version: number;
  deadline_seconds: number;
  cases: Scenario[];
};
export type Saved = {
  id: number;
  name: string;
  author: string;
  version: number;
  updated_at: string;
};
export type Result = {
  name: string;
  actual: Status;
  expected: Status;
  passed: boolean;
  reason: string;
};
export type Preview = Result & {
  beforeDeadline: Status;
  atDeadline: Status;
  withStaleRead: Status;
  withCorrectJob: Status;
};
export type Report = {
  pack: Pack;
  passed: number;
  results: Result[];
  elapsedMs: number;
};
export type Library = {
  pack: Pack;
  saved: Saved[];
  selected?: Saved & { pack: Pack };
};
export function exportJson(name: string, object: unknown) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(object, null, 2)], { type: "application/json" }),
  );
  link.download = name + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function cloneScenario(current: Scenario, pack: Pack) {
  const copy = structuredClone(current);
  let index = 1;
  do {
    copy.case_id = current.case_id.slice(0, 53) + "-copy-" + index++;
  } while (pack.cases.some((c) => c.case_id === copy.case_id));
  return { ...pack, cases: [...pack.cases, copy] };
}

export function invalidCase(c: Scenario) {
  if (!/^[\p{L}\p{N}_-]{1,64}$/u.test(c.case_id))
    return "Name the scenario using letters, numbers, dashes or underscores.";
  if (!c.branch.trim() || c.enquiry_id?.trim() === "")
    return "Complete the source fields.";
  if (
    !Number.isInteger(c.age_seconds) ||
    c.age_seconds < 0 ||
    c.age_seconds > 604800
  )
    return "Choose an age of up to seven days.";
  if (
    c.jobs.some(
      (j) => ![j.branch, j.job_id, j.enquiry_id].every((v) => v.trim()),
    )
  )
    return "Fill in each job ID, enquiry ID and branch.";
  return "";
}

export type StudioDraft = {
  pack: Pack;
  index: number;
  name: string;
  saved?: Saved;
};
