import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "./src/developer/timing.ts";

const span = (start, ms, parent = null) => ({ start, ms, parent });
test("overlapping siblings occupy their interval once and grandchildren stay inside their parent", () => {
  const metrics = analyze({
    ms: 100,
    spans: [span(0, 100), span(12, 44, 0), span(30, 40, 0), span(42, 10, 1)],
  });
  assert.equal(metrics.rows[0].self, 42);
  assert.equal(metrics.rows[0].overlap, 26);
  assert.equal(metrics.rows[1].self, 34);
  assert.deepEqual(metrics.rows[0].children, [1, 2]);
  assert.equal(metrics.rows[3].depth, 2);
  assert.equal(metrics.uncovered, 0);
  assert.equal(metrics.largest, 0);
});
test("time outside reported spans includes gaps and never sums concurrent roots", () => {
  const metrics = analyze({
    ms: 90,
    spans: [span(5, 20), span(15, 35), span(70, 5)],
  });
  assert.equal(metrics.uncovered, 40);
  assert.equal(metrics.largest, 1);
});
test("a missing parent, out-of-bounds child or late fragment is not a reliable self time", () => {
  for (const row of [
    { ms: 80, spans: [span(0, 40), span(30, 30, 0)] },
    { ms: 80, spans: [span(0, 40, 9)] },
    { ms: 80, spans: [span(79, 40)] },
    { ms: 80, incomplete: true, spans: [span(0, 40)] },
  ]) {
    const metrics = analyze(row);
    assert.equal(metrics.rows[0].self, null);
    assert.equal(metrics.largest, null);
    assert.equal(metrics.uncovered, null);
  }
});
test("zero length and millisecond rounding do not break the inspector", () => {
  const metrics = analyze({
    ms: 1.1,
    spans: [span(0, 1.1), span(0.9, 0.201, 0), span(0, 0, 0)],
  });
  assert.equal(metrics.rows[0].self, 0.9);
  assert.equal(metrics.rows[2].self, 0);
  assert.equal(metrics.uncovered, 0);
  assert.equal(analyze({ ms: 0, spans: [span(0, 0)] }).largest, null);
});
