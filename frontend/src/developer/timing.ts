import type { External } from "./data";

type Window = { start: number; end: number };
type Timing = {
  children: number[];
  depth: number;
  self: number | null;
  overlap: number | null;
};

function coverage(parts: Window[], parent: Window) {
  // Work in whole microseconds. Account for time covered by parallel children only once.
  let covered = 0,
    busy = 0,
    cursor = parent.start;
  for (const part of parts.sort((a, b) => a.start - b.start)) {
    const start = Math.max(parent.start, part.start);
    const end = Math.min(parent.end, part.end);
    covered += Math.max(0, end - Math.max(start, cursor));
    busy += Math.max(0, end - start);
    cursor = Math.max(end, cursor);
  }
  return {
    self: (parent.end - parent.start - covered) / 1000,
    overlap: (busy - covered) / 1000,
  };
}

export function analyze(trace: Pick<External, "ms" | "spans" | "incomplete">) {
  const timeline = { start: 0, end: Math.round(trace.ms * 1000) };
  const windows = trace.spans.map((s) => ({
    start: Math.round(s.start * 1000),
    end: Math.round((s.start + s.ms) * 1000),
  }));
  const roots: number[] = [];
  const rows: Timing[] = [];
  let reliable = !trace.incomplete;
  trace.spans.forEach(({ parent }, i) => {
    const p = parent == null ? undefined : rows[parent];
    if (p && parent != null) p.children.push(i);
    else if (parent == null) roots.push(i);
    else reliable = false;
    const bounds = p && parent != null ? windows[parent] : timeline;
    const item = windows[i];
    // Spans record their start and duration independently to 0.001 ms.
    if (item.start < bounds.start - 2 || item.end > bounds.end + 2)
      reliable = false;
    rows.push({
      children: [],
      depth: p ? p.depth + 1 : 0,
      self: null,
      overlap: null,
    });
  });
  let largest: number | null = null;
  const parts = (ids: number[]) => ids.map((i) => windows[i]);
  if (reliable)
    rows.forEach((row, i) => {
      const { self, overlap } = coverage(parts(row.children), windows[i]);
      row.self = self;
      row.overlap = overlap;
      if (self > 0 && (largest == null || self > (rows[largest].self ?? 0)))
        largest = i;
    });
  return {
    rows,
    largest: largest as number | null,
    uncovered: reliable ? coverage(parts(roots), timeline).self : null,
  };
}
