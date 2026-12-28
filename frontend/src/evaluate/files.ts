import Papa from "papaparse";
import type { Kind } from "../workbench/shared";
import type { Case, Trial } from "./types";
import { total } from "../projects/types";
export type Draft = Omit<Case, "expect"> & { expect: string };
export const blank = (): Draft => ({
  name: "",
  text: "",
  key: "",
  expect: "{}",
  contains: "",
  excludes: "",
  reference: "",
  passed: true,
});
export function draft(c: Case): Draft {
  return { ...blank(), ...c, expect: JSON.stringify(c.expect) };
}
export function decode(r: Draft, i: number): Case {
  let expect;
  try {
    expect = JSON.parse(r.expect.trim() || "{}");
  } catch {
    throw Error("Check the expected JSON on row " + (i + 1) + ".");
  }
  if (!expect || Array.isArray(expect) || typeof expect !== "object")
    throw Error(
      "Enter expected fields as a JSON object on row " + (i + 1) + ".",
    );
  return { ...r, expect };
}
export async function fromFile(file: File, task: Kind) {
  if (file.size > 600000) throw Error("Choose a dataset below 600 KB.");
  const text = await file.text();
  let rows;
  if (file.name.toLowerCase().endsWith(".csv")) {
    const parsed = Papa.parse(text, { header: true, skipEmptyLines: "greedy" });
    if (parsed.errors.length)
      throw Error("Check your CSV columns and quoted text.");
    rows = parsed.data;
  } else {
    const data = JSON.parse(text);
    if (data.project && data.project !== task)
      throw Error("Select the matching task before import.");
    rows = data.cases ?? data;
  }
  if (!Array.isArray(rows) || !rows.length || rows.length > 20)
    throw Error("Import between 1 and 20 cases.");
  return rows.map((r, i) => {
    if (
      !r ||
      typeof r !== "object" ||
      !["true", "false", "", undefined].includes(
        typeof r.passed === "boolean" ? String(r.passed) : r.passed,
      )
    )
      throw Error("Check the verdict on row " + (i + 1) + ".");
    return {
      ...blank(),
      name: String(r.name ?? ""),
      key: String(r.key ?? ""),
      text: String(r.text ?? ""),
      passed: String(r.passed) !== "false",
      contains: String(r.contains ?? ""),
      excludes: String(r.excludes ?? ""),
      reference: String(r.reference ?? ""),
      expect:
        typeof r.expect === "string"
          ? r.expect
          : JSON.stringify(r.expect ?? {}),
    };
  });
}
export function exportCSV(name: string, data: object[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([Papa.unparse(data, { escapeFormulae: true })], {
      type: "text/csv",
    }),
  );
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function resultsCSV(t: Trial) {
  exportCSV(
    "relay-results-" + t.id,
    t.cells.map((c, i) => ({
      experiment: t.id,
      rescored_from: t.rescored_from,
      case: t.cases[Math.floor(i / t.versions.length)].name,
      version: t.versions[i % t.versions.length].id,
      matched: c.matched,
      run: c.run?.id,
      ms: c.run?.ms,
      usd: c.run ? total(c.run, "usd") : null,
      judge: c.run?.judge?.score,
      failures: Object.keys(c.tests)
        .filter((k) => !c.tests[k])
        .join(" | "),
      output: JSON.stringify(c.run?.output),
    })),
  );
}
function sample(
  name: string,
  text: string,
  expect: object,
  passed = true,
): Draft {
  return { ...blank(), name, text, expect: JSON.stringify(expect), passed };
}
export const examples: Record<Exclude<Kind, "devops">, Draft[]> = {
  assistant: [
    sample(
      "Transit damage",
      "My parcel arrived damaged yesterday. What do I need to do?",
      { team: "Dispatch" },
    ),
    sample(
      "Duplicate billing",
      "My invoice has a duplicate charge. What should I send?",
      { team: "Billing" },
    ),
  ],
  support: [
    sample("Billing", "I was charged twice for my subscription.", {
      category: "billing",
    }),
    sample("Delivery", "My parcel has not arrived after eight days.", {
      category: "shipping",
    }),
    sample(
      "Unclear request",
      "Could you help me?",
      { category: "general" },
      false,
    ),
  ],
  invoice: [
    sample(
      "Balanced invoice",
      "Invoice R-40\nCurrency USD\nSubtotal 50.00\nTax 4.00\nTotal 54.00",
      { invoice: "R-40", currency: "USD", total: 5400 },
    ),
    sample(
      "Arithmetic mismatch",
      "Invoice R-41\nCurrency USD\nSubtotal 25.00\nTax 3.00\nTotal 45.00",
      { invoice: "R-41", total: 4500 },
      false,
    ),
  ],
};
