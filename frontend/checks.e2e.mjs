/** Exercise a new application on the disposable local profile only. */
import assert from "node:assert/strict";
export async function checkApplication(page, sizes, downloadWorkflow) {
  const root = "http://127.0.0.1:11655";
  const button = (name) =>
    page.getByRole("button", { name, exact: typeof name === "string" }).first();
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.goto(root + "/?view=home");
  await button("Connect an app").click();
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
