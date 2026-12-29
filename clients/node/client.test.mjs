import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { RelayClient, RelayError } from "./index.mjs";

async function local(t, fn) {
  const server = createServer(fn);
  await new Promise((res) => server.listen(0, "127.0.0.1", res));
  t.after(() => new Promise((res) => server.close(res)));
  return new RelayClient({ key: "fixture", port: server.address().port });
}
test("keep credentials on loopback and require a stable request ID", async (t) => {
  let n = 0;
  const app = await local(t, (req, res) => {
    n++;
    assert.equal(req.headers.authorization, "Bearer fixture");
    res.writeHead(302, { location: "/redirect" });
    res.end();
  });
  assert.throws(
    () => new RelayClient({ key: "fixture", port: "1654/path" }),
    RelayError,
  );
  assert.equal(JSON.stringify(app).includes("fixture"), false);
  await assert.rejects(app.invoke("Question", ""), RelayError);
  await assert.rejects(app.status(), RelayError);
  assert.equal(n, 1);
});
test("nested spans exclude application inputs and returns", async (t) => {
  let wire;
  const app = await local(t, (req, res) => {
    let body = "";
    req.on("data", (x) => (body += x));
    req.on("end", () => {
      wire = JSON.parse(body);
      res.end(JSON.stringify({ stored: true }));
    });
  });
  const value = await app.trace("Check", async (span) => {
    const input = await span("Read", "tool", async () => "PRIVATE_INPUT");
    return span("Answer", "chain", async (child) =>
      child("Generate", "model", async () => input + "SECRET_RESULT", {
        model: "test",
        input: 20,
        output: 8,
      }),
    );
  });
  assert.ok(value.receipt.stored);
  assert.equal(value.result, "PRIVATE_INPUTSECRET_RESULT");
  assert.deepEqual(
    wire.spans.map((s) => s.parent),
    [null, null, 1],
  );
  assert.equal(wire.spans[2].input, 20);
  assert.ok(!JSON.stringify(wire).includes("PRIVATE_INPUT"));
  assert.ok(!JSON.stringify(wire).includes("SECRET_RESULT"));
  await assert.rejects(
    app.trace("Retry", (span) =>
      span("Check", "tool", async () => {
        throw new Error("HIDDEN_REASON");
      }),
    ),
    /HIDDEN_REASON/,
  );
  assert.equal(wire.failed, true);
  assert.equal(wire.spans[0].failed, true);
  assert.ok(!JSON.stringify(wire).includes("HIDDEN_REASON"));
});
test("parallel context and exporter outages preserve the app result", async (t) => {
  const client = await local(t, (req, res) => {
    res.writeHead(503);
    res.end();
  });
  let envelope;
  client.submit = async (body) => {
    envelope = body;
    throw Error("offline");
  };
  const call = await client.trace(
    "Checkout",
    async (span) => {
      return Promise.all(
        ["read", "write"].map((label) =>
          span(label, "chain", async () =>
            client.observe("tool", "tool", async () => label),
          ),
        ),
      );
    },
    "demo",
    { session_id: "sandbox", correlation_id: "receipt" },
  );
  assert.deepEqual(call.result, ["read", "write"]);
  assert.equal(call.receipt, null);
  assert.equal(call.error, "Trace export failed");
  assert.equal(envelope.session_id, "sandbox");
  for (const child of envelope.spans.filter((s) => s.kind === "tool"))
    assert.equal(envelope.spans[child.parent].kind, "chain");
  assert.equal(envelope.spans.length, 4);
});
