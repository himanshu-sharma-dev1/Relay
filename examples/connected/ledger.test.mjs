import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ledger, source } from "./invoices.mjs";

function open(t) {
  delete process.env.RELAY_CLIENT_KEY;
  delete process.env.RELAY_TRACE_KEY;
  const dir = mkdtempSync(join(tmpdir(), "relay-ledger-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("saving a correction preserves the old invoice and rejects stale edits", async (t) => {
  const dir = open(t);
  const db = ledger(dir);
  const original = source(db.get("IV-275"));
  const revised = original.text.replace("275.00", "225.00");
  const edit = { ...original, op: "save", text: revised };
  const next = await db.action(edit);
  assert.equal(next.version, 2);
  assert.deepEqual(next.past.map(source), [original]);
  assert.equal(next.receipt, null);
  await assert.rejects(db.action(edit), /revision/);
  await assert.rejects(db.action({ ...edit, version: 2 }), /Edit the invoice/);
  db.close();
  const reopened = ledger(dir);
  assert.deepEqual(reopened.get(original.id), next);
  assert.equal(reopened.state().items.length, 4);
  reopened.close();
});
test("a missing SDK key cannot make a request or fabricate a receipt", async (t) => {
  const db = ledger(open(t));
  const row = await db.action({ op: "create", text: "Invoice IV-A" });
  for (const op of ["generate", "collect", "verify", "recover"]) {
    await assert.rejects(
      db.action({ op, ...source(row) }),
      /Connect a server key/,
    );
  }
  for (const text of ["", " ", "\0", "x".repeat(6001), 77]) {
    await assert.rejects(db.action({ op: "create", text }), /6,000/);
  }
  assert.deepEqual(db.get(row.id), row);
  db.close();
});
