/** Run with Node.js 22 or later. Use only on your backend. */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { RelayClient, RelayError } from "./index.mjs";

const config = JSON.parse(
  readFileSync(new URL("relay.json", import.meta.url), "utf8"),
);
const base = "http://127.0.0.1:" + config.port + "/?view=";
const report = (data) => console.log(JSON.stringify(data));
async function connect(kind) {
  const variable = {
    ingest: "RELAY_TRACE_KEY",
    invoke: "RELAY_CLIENT_KEY",
    check: "RELAY_CHECK_KEY",
  }[kind];
  const key = process.env[variable];
  if (!key) throw new Error("Set " + variable + " in the server environment.");
  const client = new RelayClient({ key, port: config.port });
  const status = await client.status();
  if (status.kind !== kind || status.application !== config.application)
    throw new Error("Choose a " + kind + " key from the selected application.");
  if (status.target)
    throw new Error(
      "Use the original app for a reviewed return. This sample needs a text agent key.",
    );
  return client;
}
async function main() {
  const [mode = "trace", requestId] = process.argv.slice(2);
  if (!["trace", "invoke", "receipt", "check"].includes(mode))
    throw new Error("Use check, trace, invoke or receipt.");
  const id = requestId || "sample-" + randomUUID();
  if (!/^[A-Za-z0-9_.:-]{1,96}$/.test(id) || (mode === "receipt" && !requestId))
    throw new Error("Supply a stable, non-sensitive request ID.");
  if (mode === "check") {
    const client = await connect("check");
    // Replace these records with trusted fields and the result of your own app.
    report(await client.check({ seat: "12A" }, { seat: "4C" }, id));
    return report({
      history: base + "developer&focus=checks-" + config.application,
    });
  }
  if (mode === "receipt") {
    const output = await (await connect("invoke")).receipt(id);
    return report({
      run: output.run_id,
      passed: output.passed,
      receipt_read: true,
    });
  }
  const monitor = await connect("ingest");
  let text, client;
  if (mode === "invoke") {
    if (process.stdin.isTTY)
      throw new Error(
        "Review the input file first. Then redirect it into this command.",
      );
    const raw = readFileSync(0, "utf8").replace(/\r\n?/g, "\n");
    text = raw.trim();
    if (
      !text ||
      Array.from(raw.replace(/\n$/, "")).length > 6000 ||
      text.includes("\0")
    )
      throw new Error(
        "Supply an approved text input of up to 6000 characters.",
      );
    client = await connect("invoke");
  }
  report({ request_id: id, practice: config.practice });
  const context = { correlation_id: id, session_id: "starter-node" };
  const { result, receipt } = await monitor.trace(
    "Node · app request",
    (span) =>
      span("Handle request", "chain", async (child) => {
        if (!client) {
          // Replace this sample with your own work. Span names stay static.
          const items = await child("Read line items", "tool", () => [
            [2, 9500],
            [1, 2500],
          ]);
          const subtotal = await child("Calculate subtotal", "step", () =>
            items.reduce((sum, [qty, cost]) => sum + qty * cost, 0),
          );
          await child("Check total", "check", () => {
            if (subtotal + 1000 !== 22500)
              throw new Error("Unexpected amount.");
          });
          return;
        }
        const response = await child("Invoke agent", "http", () =>
          client.invoke(text, id, context),
        );
        context.invocation = response.invocation;
        await child("Check Relay receipt", "check", async () => {
          if (!isDeepStrictEqual(response, await client.receipt(id)))
            throw new Error("Response and stored receipt differ.");
        });
        return response;
      }),
    undefined,
    context,
  );
  if (result)
    report({
      run: result.run_id,
      passed: result.passed,
      receipt_read: true,
      request: base + "developer&focus=invocation-" + result.invocation,
    });
  if (!receipt)
    throw new Error(
      "Trace export failed. Check the request ID before retrying.",
    );
  report({
    trace: base + "traces&focus=live-" + receipt.id,
    spans: receipt.spans,
  });
}
main().catch((error) => {
  console.error(
    error instanceof RelayError
      ? "Relay request failed (" +
          (error.status || "connection") +
          "). Check the key and port. Read the receipt before retrying an invocation."
      : error.message,
  );
  process.exitCode = 1;
});
