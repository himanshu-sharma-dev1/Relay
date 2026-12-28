import assert from "node:assert/strict";
export async function testStudio({ page, button, shot, fits }) {
  await button("Scenario studio").click();
  await button("Run suite").click();
  await page.getByText("15 of 15 passed").waitFor();
  await shot("suite");
  await button("Edit scenario 13").click();
  await page.locator(".studio-verdict [role=status] .tag.mismatch").waitFor();
  await fits();
  await shot("studio");
  await page.getByLabel("Age in seconds").fill("299");
  await page.locator(".studio-verdict [role=status] .tag.pending").waitFor();
  await button("5 min deadline").click();
  await page.locator(".studio-verdict [role=status] .tag.mismatch").waitFor();
  await page.getByLabel("Job 1 Owner").fill("route-b");
  await page.locator(".studio-verdict [role=status] .tag.verified").waitFor();
  await button("Run suite").click();
  await page.getByText("14 of 15 passed").waitFor();
  await page.getByLabel("Show failures only (1)").check();
  assert.equal(await page.locator("button.suite-line").count(), 1);
  await page.getByLabel("Suite name").fill("Routing");
  await button("Save suite").click();
  await page.getByText("Saved Routing · v1").waitFor();
  const saved = page.waitForEvent("download");
  await button("Export JSON").click();
  const file = await saved;
  assert.equal(file.suggestedFilename(), "relay-scenarios.json");
  await page.getByLabel("Test collection").selectOption("");
  await page.getByLabel("Import suite file").setInputFiles(await file.path());
  await page.getByText("14 of 15 passed").waitFor();
  await button("Edit scenario 13").click();
  await page.getByLabel("Job 1 Owner").fill("");
  await page.locator(".studio-verdict [role=status] .tag.mismatch").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await fits();
  await shot("mobile-studio");
  await page.setViewportSize({ width: 1440, height: 950 });
  await button("Save to inbox").click();
  await page
    .locator(".case code")
    .filter({ hasText: /^STU-/ })
    .first()
    .waitFor();
  await page.locator(".case .tag.mismatch").waitFor();
  await page
    .getByLabel("Search enquiries")
    .evaluate((el) => el.value)
    .then((k) => assert.ok(k.startsWith("STU-")));
  await button("Preview change").waitFor();
  await button("Scenario studio").click();
  await page.locator(".studio-verdict [role=status] .tag.mismatch").waitFor();
  assert.equal(await page.getByLabel("Age in seconds").inputValue(), "300");
  page.once("dialog", (dialog) => dialog.accept());
  await button("Reset demo").click();
  await page.locator(".list .item").nth(14).waitFor({ state: "attached" });
  await button("Preview change").waitFor();
}
