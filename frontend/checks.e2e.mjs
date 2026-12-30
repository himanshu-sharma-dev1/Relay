/** Exercise a new application on the disposable local profile only. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
export async function checkApplication(page, sizes, downloadWorkflow) {
  const root = "http://127.0.0.1:11655";
  const button = (name) =>
    page.getByRole("button", { name, exact: typeof name === "string" }).first();
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto(root + "/?view=home");
  await button("Connect an app").click();
  for (const [label, changed, extra] of [
    ["Shopify", "currency", "discount"],
    ["Hugging Face", "task", "context_window"],
  ]) {
    await button("Check " + label).click();
    const panel = page.getByRole("region", { name: label + " source check" });
    await panel.getByText(/Recorded source/).waitFor();
    assert.equal(await panel.getByText("Read live").count(), 0);
    await button("Compare fields").click();
    await panel.getByText("Hold · 2 differences").waitFor();
    await panel
      .getByRole("row")
      .filter({ hasText: changed })
      .getByText("Changed")
      .waitFor();
    await panel
      .getByRole("row")
      .filter({ hasText: extra })
      .getByText("Unexpected")
      .waitFor();
    assert.equal(await panel.getByText("Suggest with Gemini").count(), 0);
    await sizes(page, label + "-hold");
    await button("Use source & recheck").click();
    await panel.getByText("Source matches").waitFor();
    await button("Reset draft").click();
    await button("Compare fields").click();
    await button("Replay Gemini proposal").click();
    await panel.getByText("Recorded Gemini proposal").waitFor();
    await panel.getByText(/Original call/).waitFor();
    await button("Back to draft").click();
    await panel.getByLabel("Listing draft").waitFor();
    await button("Review proposal").click();
    await button("Use proposal & recheck").click();
    await panel.getByText("Source matches").waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      button("Save report").click(),
    ]);
    const report = JSON.parse(readFileSync(await download.path(), "utf8"));
    assert.equal(report.original.state, "hold");
    assert.equal(report.result.state, "match");
    assert.equal(report.mode, "recorded");
    assert.equal(report.advice.recorded, true);
    assert.equal(report.correction, "gemini");
    assert.doesNotMatch(
      JSON.stringify(report),
      /"snapshot"|google-bert|Sweatpants|USD|128000/,
    );
    const draft = panel.getByLabel("Listing draft");
    await draft.fill('{"price":10,"price":12}');
    await button("Compare fields").click();
    await panel.getByText(/repeated JSON/).waitFor();
    await button("All connections").click();
  }
  console.log(
    "Shopify & Hugging Face · recorded, corrected, exported and malformed input rejected",
  );
  const demo = page.getByRole("region", { name: "Preview a data check" });
  await button("Compare fields").click();
  for (const label of ["Changed", "Unexpected", "Missing", "Match"])
    await demo.getByText(label, { exact: true }).waitFor();
  await sizes(page, "check-preview");
  await demo
    .getByLabel("AI output")
    .fill(await demo.getByLabel("Trusted reference").inputValue());
  await button("Compare fields").click();
  await demo.getByText("Source matches", { exact: true }).waitFor();
  await page.getByLabel("App name").fill("FlightDesk");
  await button("Register & create check key").click();
  const field = page.getByLabel("One-time client key");
  await field.waitFor();
  assert.equal(await field.getAttribute("type"), "password");
  await button("Send test check").click();
  const history = page.getByRole("region", { name: "Data check history" });
  await history.getByText("Changed", { exact: true }).waitFor();
  await button("Done with key").click();
  await page.waitForURL(/focus=checks-\d+-\d+/);
  await page.reload();
  await history.getByText("Hold", { exact: true }).waitFor();
  assert.equal(await field.count(), 0);
  assert.doesNotMatch(
    await history.locator(".dc-fields").textContent(),
    /12A|17900|4C/,
  );
  await sizes(page, "check-history");
  for (const lang of ["Python", "Node.js", "cURL"]) {
    await button(lang).click();
    const code = await page.getByLabel("Server example").textContent();
    assert(
      code.includes(root + "/api/v1/sdk/check") &&
        code.includes("RELAY_CHECK_KEY") &&
        !code.includes("rly_"),
    );
  }
  await button("n8n").click();
  await downloadWorkflow("Download n8n workflow", "check", ["sdk/check"]);
  await button(/Send traces/).click();
  await button("Create trace key").click();
  await button("Send test trace").click();
  await button(/Open trace #/).waitFor();
  await button("Done with key").click();
  await button("n8n").click();
  await downloadWorkflow("Download n8n workflow", "traces", ["sdk/traces"]);
  await button("Manage keys").click();
  await button("1 check").click();
  await history.getByText("Hold", { exact: true }).waitFor();
  console.log(
    "Connect · unsaved preview, registered app, separate checks and traces, reload and two clean n8n exports",
  );
}
