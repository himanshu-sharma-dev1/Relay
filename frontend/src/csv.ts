import Papa from "papaparse";

const columns = {
  source: ["enquiry_id", "branch", "submitted_at"],
  crm: ["job_id", "enquiry_id", "branch", "owner"],
} as const;
type Field = (typeof columns.crm)[number] | "submitted_at";
export type Source = keyof typeof columns;
export type Sheet = {
  kind: Source;
  name: string;
  headers: string[];
  rows: string[][];
  fields: readonly Field[];
  mapping: number[];
};
const aliases: Record<Field, string[]> = {
  enquiry_id: [
    "enquiryid",
    "inquiryid",
    "requestid",
    "relayenquiryid",
    "externalid",
    "submissionid",
  ],
  branch: ["branch", "relaybranch", "location", "office", "team"],
  submitted_at: [
    "submittedat",
    "submissiontime",
    "timestamp",
    "createdat",
    "createddate",
  ],
  job_id: ["jobid", "dealid", "ticketid", "recordid"],
  owner: [
    "owner",
    "hubspotownerid",
    "assignedto",
    "assignee",
    "dealowner",
    "ownerid",
  ],
};

export function parse(kind: Source, name: string, content: string): Sheet {
  const parsed = Papa.parse<string[]>(content, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";", "\t"],
    dynamicTyping: false,
  });
  if (parsed.errors.some((err) => err.type === "Quotes"))
    throw Error("Check CSV quoting in " + name);
  const [header, ...rows] = parsed.data;
  if (!header?.length || header.length > 120)
    throw Error("Use a header row with up to 120 columns.");
  if (
    rows.length > (kind === "source" ? 200 : 500) ||
    (!rows.length && kind === "source")
  )
    throw Error(
      kind === "source"
        ? "Include 1–200 enquiries."
        : "Use a maximum of 500 CRM records.",
    );
  if (rows.some((r) => r.length !== header.length))
    throw Error("Each row must have the same column count as the header.");
  const headers = header.map((h) => h.trim());
  const fields = columns[kind];
  const normalized = headers.map((h) =>
    h.toLowerCase().replace(/[^a-z0-9]/g, ""),
  );
  const mapping = fields.map((f) => {
    const matches = normalized
      .map((v, i) => (aliases[f].includes(v) ? i : -1))
      .filter((i) => i >= 0);
    return matches.length === 1 ? matches[0] : -1;
  });
  return { kind, name, headers, fields, rows, mapping };
}

export function ready(sheet?: Sheet): sheet is Sheet {
  return (
    !!sheet &&
    sheet.mapping.every((i) => i >= 0) &&
    new Set(sheet.mapping).size === sheet.mapping.length
  );
}
export function extract(sheet: Sheet) {
  if (!ready(sheet))
    throw Error("Map each required field to a different column.");
  return sheet.rows.map((row, index) => {
    const selected = sheet.mapping.map((i, k) => {
      const value = row[i].trim();
      const field = sheet.fields[k];
      if (field === "owner") return value ? "Assigned" : "";
      if (!value)
        throw Error(
          sheet.name + " · missing " + field + " on row " + (index + 2),
        );
      if (field === "submitted_at") {
        if (
          !/(Z|[+-]\d\d:?\d\d)$/i.test(value) ||
          !Number.isFinite(Date.parse(value))
        )
          throw Error(
            "Row " +
              (index + 2) +
              " needs a submission timestamp with time zone, e.g. 2025-02-03T10:00:00Z.",
          );
        return new Date(value).toISOString();
      }
      return value;
    });
    return selected;
  });
}
export function prepare(source: Sheet, crm: Sheet) {
  const enquiries = extract(source);
  const jobs = extract(crm);
  const keys = new Set(enquiries.map((r) => r[0]));
  const included = jobs.filter((r) => keys.has(r[1]));
  if (keys.size !== enquiries.length)
    throw Error("Source enquiry IDs must be unique. Check your mapping.");
  if (new Set(included.map((r) => r[0])).size !== included.length)
    throw Error("CRM job IDs must be unique. Check your mapping.");
  const toCsv = (sheet: Sheet, values: string[][]) =>
    Papa.unparse([Array.from(sheet.fields), ...values]);
  return {
    source: toCsv(source, enquiries),
    crm: toCsv(crm, included),
    unrelated: jobs.length - included.length,
    matched: new Set(included.map((r) => r[1])).size,
  };
}
