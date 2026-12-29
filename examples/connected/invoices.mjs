/** App-owned ledger. The Relay client is the only dependency outside Node. */
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { RelayClient, RelayError } from "../../clients/node/index.mjs";

function check(condition, message) {
  if (!condition) throw new Error(message);
}
function event(item, name) {
  item.events.push({ event: name, at: new Date().toISOString() });
}
export function source({ id, version, text }) {
  return { id, version, text };
}
function requestId(item) {
  return "invoice-" + item.id + "-v" + item.version;
}
function row(id, title, text) {
  return {
    id,
    title,
    text,
    meta: {},
    version: 1,
    events: [{ event: "Invoice received", at: new Date().toISOString() }],
    past: [],
    result: null,
    trace: null,
    receipt: null,
  };
}
export function ledger(root) {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(root, "invoices.sqlite3"));
  db.exec(
    "CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, payload TEXT NOT NULL)",
  );
  function add(key, title, text) {
    const item = row(key, title, text);
    db.prepare("INSERT OR IGNORE INTO records VALUES(?,?)").run(
      key,
      JSON.stringify(item),
    );
    return item;
  }
  function get(id) {
    const r =
      typeof id === "string" &&
      db.prepare("SELECT payload FROM records WHERE id=?").get(id);
    check(r, "Choose an existing invoice.");
    return JSON.parse(r.payload);
  }
  function update(item, before) {
    const result = db
      .prepare("UPDATE records SET payload=? WHERE id=? AND payload=?")
      .run(JSON.stringify(item), item.id, before);
    check(
      result.changes === 1,
      "The document changed. Check its current revision.",
    );
    return JSON.stringify(item);
  }
  for (const [id, title, tax, total, currency] of [
    ["IV-408", "Unsupported currency", "10.00", "225.00", "CAD"],
    ["IV-315", "Unreadable tax", "illegible", "225.00", "USD"],
    ["IV-225", "Freight services", "10.00", "225.00", "USD"],
    ["IV-275", "Printed total mismatch", "10.00", "275.00", "USD"],
  ]) {
    add(
      id,
      title,
      "Invoice " +
        id +
        "\nCurrency " +
        currency +
        "\nSubtotal 215.00\nTax " +
        tax +
        "\nTotal " +
        total,
    );
  }
  const client = process.env.RELAY_CLIENT_KEY ? new RelayClient() : null;
  const events = process.env.RELAY_TRACE_KEY
    ? new RelayClient({ key: process.env.RELAY_TRACE_KEY })
    : null;
  function state() {
    return {
      kind: "invoice",
      sdk: "Node",
      port: Number(process.env.RELAY_PORT || 1654),
      connected: !!client,
      recorded: process.env.RELAY_RECORDED === "1",
      items: db
        .prepare("SELECT payload FROM records ORDER BY rowid DESC LIMIT 100")
        .all()
        .map((r) => JSON.parse(r.payload)),
    };
  }
  async function action({ id, op, version, text }) {
    if (["create", "save"].includes(op))
      check(
        typeof text === "string" &&
          text.trim().length > 0 &&
          text.length <= 6000 &&
          !text.includes("\0"),
        "Use up to 6,000 characters of invoice text.",
      );
    if (op === "create")
      return add("IV-" + randomUUID().slice(0, 8), "New invoice", text);
    const item = get(id);
    let before = JSON.stringify(item);
    check(item.version === version, "Check this revision again.");
    const key = requestId(item);
    if (op === "save") {
      check(
        text !== item.text,
        "Edit the invoice before saving a new revision.",
      );
      const { past, ...previous } = item;
      item.past.push(previous);
      Object.assign(item, {
        version: version + 1,
        text,
        result: null,
        trace: null,
        receipt: null,
        elapsed: null,
        events: [],
      });
      event(item, "Source revised · new approval required");
    } else {
      check(client, "Connect a server key before calling Relay.");
      if (op === "generate" || op === "recover") {
        const started = performance.now();
        const r =
          op === "generate"
            ? await client.invoke(item.text, key, {
                record: { id, version },
                session_id: id,
                correlation_id: key,
              })
            : await client.receipt(key);
        check(r.delivery?.source_id === id, "Set the invoice application key.");
        item.elapsed ??= Math.round((performance.now() - started) * 100) / 100;
        item.result = r;
        event(
          item,
          op === "recover"
            ? "Existing receipt read"
            : r.passed
              ? "Extraction ready for approval"
              : "Held by checks",
        );
        if (events && !item.trace)
          try {
            item.trace = await events.submit({
              trace_id: "client-" + key,
              name: "Invoice extraction",
              invocation: r.invocation,
              correlation_id: key,
              session_id: id,
              ms: item.elapsed,
              failed: !r.passed,
              spans: [
                { kind: "chain", name: "Document review", ms: item.elapsed },
                {
                  kind: "http",
                  name: "Relay invocation",
                  status: 200,
                  ms: item.elapsed,
                  parent: 0,
                },
                {
                  kind: "check",
                  name: "Invoice checks",
                  ms: 0,
                  start: item.elapsed,
                  failed: !r.passed,
                  parent: 0,
                },
              ],
            });
          } catch {
            event(
              item,
              "Trace unavailable · read the receipt again to retry telemetry.",
            );
          }
      } else if (["collect", "verify"].includes(op) && item.result) {
        if (op === "collect" && !item.receipt) {
          const { receipt, ...state } = await client.pull(key);
          if (!receipt) {
            item.result.delivery = state;
            event(item, "No return available · " + state.state);
            update(item, before);
            return item;
          }
          check(
            item.result.passed &&
              receipt.decision &&
              receipt.source_id === id &&
              receipt.version === version &&
              receipt.kind === "invoice" &&
              receipt.request_id === key &&
              receipt.run_id === item.result.run_id,
            "This draft refers to a different invoice.",
          );
          assert.deepEqual(
            receipt.output,
            item.result.output,
            "Returned fields changed.",
          );
          item.receipt = receipt;
          event(item, "Approved record saved once in the local ledger");
          before = update(item, before);
        }
        const { receipt, ...verified } = await client.verify(key);
        item.result.delivery = verified;
        event(item, "Independent destination read · " + verified.state);
      } else throw new Error("Choose a valid action.");
    }
    update(item, before);
    return item;
  }
  return { state, action, get, close: () => db.close() };
}
export function explain(error) {
  if (error instanceof RelayError)
    return error.status === 404
      ? "No saved request for this version."
      : "Check the connection and source. Read the saved receipt before retrying.";
  return error instanceof TypeError || error.code
    ? "Check the current invoice and its version."
    : error.message;
}
