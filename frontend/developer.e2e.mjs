import assert from "node:assert/strict";
import { RelayClient } from "../clients/node/index.mjs";
import { processTicket } from "../examples/fielddesk/connected.mjs";
export async function testClients({ page, button, sizes }) {
  await button("Developer hub").click();
  await button("Register application").click();
  await page.getByLabel("Application name").fill("Parcel service");
  await button("Save application").click();
  await page.getByText(/App #\d+ · 0 active keys/).waitFor();
  assert.equal(
    await page
      .getByLabel("Application and environment")
      .locator("option:checked")
      .textContent(),
    "Parcel service · development",
  );
  await page.getByLabel("Client name").fill("Triage app");
  await page
    .getByRole("combobox", { name: /Permission/ })
    .selectOption("ingest");
  await sizes("client-setup");
  await button("Create key").click();
  const token = await page.getByLabel("New client key").inputValue();
  await button("Test key").click();
  await page.getByText("Connected · Triage app").waitFor();
  await button("Send trace ping").click();
  await page.getByText(/Connectivity check stored/).waitFor();
  await button("Done").click();
  await button("Request tester").click();
  await page.getByLabel("Client key", { exact: true }).fill(token);
  await page.getByRole("combobox", { name: /Endpoint/ }).selectOption("traces");
  await button("Send request").click();
  await page.locator(".dev-response").waitFor();
  assert.match(
    await page.locator(".dev-response").innerText(),
    /"stored": true/,
  );
  await button("App traces").click();
  await button("Export spans").waitFor();
  await sizes("client-traces");
  await button("Integration guide").click();
  await button("Node.js").click();
  await page.getByText(/node examples\/fielddesk\/connected/).waitFor();
  await button("OpenTelemetry").click();
  await page
    .getByText("python examples/fielddesk/otel.py", { exact: true })
    .waitFor();
  await sizes("otel-guide");
  await button("n8n").click();
  const download = page.waitForEvent("download");
  await button("Download n8n workflow").click();
  assert.equal((await download).suggestedFilename(), "relay-n8n.json");
  await sizes("n8n-sample");
  await button("Clients").click();
  await page.getByLabel("Client name").fill("Dispatch JS");
  await page
    .getByRole("combobox", { name: /Permission/ })
    .selectOption("invoke");
  await button("Create key").click();
  const issued = await page.getByLabel("New client key").inputValue();
  await button("Done").click();
  const port = Number(new URL(page.url()).port);
  const client = new RelayClient({ key: issued, port });
  const trace = new RelayClient({ key: token, port });
  const question = "Report a damaged parcel";
  const tags = { correlation_id: "cart-42", session_id: "support-call" };
  const { result, receipt } = await processTicket(
    client,
    trace,
    question,
    "node-package-01",
    tags,
  );
  assert.equal(receipt.spans, 4);
  assert.equal(result.passed, true);
  assert.deepEqual(
    await client.invoke(question, "node-package-01", tags),
    result,
  );
  await assert.rejects(
    client.invoke("A different request", "node-package-01"),
    { status: 409 },
  );
  await button("Refresh clients").click();
  await button("Client requests").click();
  await page.getByText("1 receipt read", { exact: true }).waitFor();
  await page.getByText(/1 replay$/).waitFor();
  await sizes("client-requests");
  await button("App trace #" + receipt.id).click();
  await page.getByText("Correlation cart-42").waitFor();
  await page.getByLabel("Waterfall zoom").selectOption("2");
  await sizes("app-trace");
  await button("Show all app traces").click();
  await button("Pause updates").click();
  await page.getByText("Inspection paused").waitFor();
  await trace.submit({
    trace_id: "check-live",
    name: "Delayed app trace",
    ms: 3,
    spans: [{ name: "Verify receipt", kind: "tool", failed: true, ms: 2 }],
  });
  await button("Show 1 update").click();
  await page.getByRole("heading", { name: "Delayed app trace" }).waitFor();
  await page.getByLabel("Signal", { exact: true }).selectOption("tool");
  await page.getByText(/Latest 1 of 1 matching app traces/).waitFor();
  await button("Reset filters").click();
  await page.getByRole("button", { name: /Fielddesk · Node.js/ }).click();
  await page.getByRole("button", { name: /Request #.*1 read/ }).click();
  await button("Trace #" + result.run_id).click();
  await button("Inspect run " + result.run_id).waitFor();
  await page.reload();
  assert.equal(
    await button("Inspect run " + result.run_id).getAttribute("aria-pressed"),
    "true",
  );
  await button("Developer hub").click();
  for (let i = 0; i < 2; i++) {
    page.once("dialog", (dialog) => dialog.accept());
    await button("Revoke").first().click();
    await page.getByText("Revoked", { exact: true }).nth(i).waitFor();
  }
  await assert.rejects(client.status(), { status: 403 });
  await button("Team access").click();
  await button("Key history").waitFor();
  await page.getByLabel("Show app permissions").selectOption("invoke");
  await button("1 request").waitFor();
  await sizes("team-clients");
  await button("1 request").click();
  await button("Show all clients").waitFor();
  await page.getByText("1 receipt read", { exact: true }).waitFor();
  await button("Team access").click();
  await button("Key history").click();
  await page.getByText(/Revoked invoke key/).waitFor();
  await page.getByLabel("Activity type").selectOption("experiments");
  await page
    .getByText(/Experiment #/)
    .first()
    .waitFor();
  await sizes("experiment-activity");
  await button("Results").first().click();
  await button("Rescore saved answers").waitFor();
  await button("Plugins").click();
  await button("n8n").click();
  await button("Connect a published agent").click();
  await button("Download n8n workflow").waitFor();
}
