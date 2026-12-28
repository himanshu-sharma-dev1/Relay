import assert from "node:assert/strict";
export async function testClients({ page, button, sizes }) {
  await button("Developer hub").click();
  await page.getByLabel("Client name").fill("Triage app");
  await page
    .getByRole("combobox", { name: /Permission/ })
    .selectOption("ingest");
  await sizes("client-setup");
  await button("Create key").click();
  const token = await page.getByLabel("New client key").inputValue();
  await button("Test key").click();
  await page.getByText("Connected · Triage app").waitFor();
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
  page.once("dialog", (dialog) => dialog.accept());
  await button("Revoke").click();
  await page.getByText("Revoked", { exact: true }).waitFor();
}
