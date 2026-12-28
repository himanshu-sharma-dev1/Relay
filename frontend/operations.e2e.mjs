import assert from "node:assert/strict";
export async function testOperations({ page, button, shot, fits }) {
  await button("Routing rules").click();
  await page.getByLabel("Rule name").fill("Investigate duplicates");
  await page.getByLabel("When outcome is").selectOption("duplicate");
  await page
    .getByRole("combobox", { name: "Assign to" })
    .selectOption("Demo reviewer");
  await page.getByLabel("Tag", { exact: true }).fill("Dispatch");
  await button("Preview matches").click();
  await page.getByText("1 eligible existing incident").waitFor();
  await shot("routing");
  await button("Publish rule").click();
  await button("Apply to eligible cases").click();
  await page.getByText("1 untouched incident updated.").waitFor();
  await button("Pause").click();
  await button("Enable").waitFor();
  await button("Incidents").click();
  await page
    .locator(".ticket-owner")
    .filter({ hasText: "Demo reviewer" })
    .waitFor();
  await page.getByLabel("Select ENQ-1052").check();
  await page.getByLabel("Bulk action").selectOption("acknowledge");
  await button("Apply").click();
  await page.locator(".lane.working .ticket").waitFor();
  await page.getByLabel("Select ENQ-1050").check();
  await page.getByLabel("Select ENQ-1053").check();
  await page.getByLabel("Bulk action").selectOption("escalate");
  await button("Apply").click();
  await page.locator(".lane.escalated .ticket").nth(1).waitFor();
  await page
    .getByLabel("Select ENQ-1051")
    .count()
    .then((n) => assert.equal(n, 0));
  await page.getByLabel("Select ENQ-1054").check();
  await page.getByLabel("Bulk action").selectOption("snooze");
  await button("Apply").click();
  await page.locator(".lane.snoozed .ticket").waitFor();
  await fits();
  await shot("board");
  const saved = page.waitForEvent("download");
  await button("Export CSV").click();
  assert.match((await saved).suggestedFilename(), /incidents.csv$/);
  await button("List view").click();
  await page.locator(".ticket-list .ticket").first().waitFor();
  await page.getByLabel("Priority filter").selectOption("critical");
  assert.equal(await page.locator(".ticket").count(), 2);
  await button("Activity log").click();
  await page.getByText("Escalated for review").first().waitFor();
  await shot("events");
  await button("Approvals").click();
  await button("View mismatches").click();
  await page.locator(".case .tag.mismatch").waitFor();
  await page.getByRole("button", { name: /All enquiries/ }).click();
  await page.locator(".list .item").filter({ hasText: "No owner" }).click();
  await button("Preview change").click();
  await button("Close review").click();
  await button("Approvals").click();
  await button("Open for review").click();
  await button("Review plan").click();
  await page.getByLabel("Review reason").fill("Waiting for confirmation");
  await button("Cancel").click();
  await page.getByText(/Plan \d+ cancelled/).waitFor();
  await button("Approvals").click();
  await page.locator(".label.cancelled").waitFor();
  await shot("approvals");
  await page.setViewportSize({ width: 390, height: 844 });
  await fits();
  await button("Open navigation").click();
  await button("Incidents").click();
  await page.locator(".ticket").first().waitFor();
  await fits();
  await shot("mobile-board");
  await page.setViewportSize({ width: 1440, height: 950 });
  await button("Incidents").waitFor();
  page.once("dialog", (dialog) => dialog.accept());
  await button("Reset demo").click();
  await button("Preview change").waitFor();
}
