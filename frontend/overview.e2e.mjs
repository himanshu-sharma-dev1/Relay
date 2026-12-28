import assert from "node:assert/strict";
export async function testOverview({ page, button, shot, fits }) {
  await button("Workflow Success 12").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await fits();
  await shot("overview");
  const file = page.waitForEvent("download");
  await button("Shift brief").click();
  assert.match((await file).suggestedFilename(), /^relay-brief-.*txt$/);
  await page.getByLabel("Monitor period").selectOption("24h");
  await button("Workflow Success 12").waitFor();
  await button("Success to Mismatch · 2").focus();
  await page.keyboard.press("Enter");
  await page.locator(".case .tag.mismatch").waitFor();
  assert.equal(await page.locator(".list .item").count(), 2);
  assert.equal(
    await page.getByLabel("Search enquiries").inputValue(),
    "attempt:success",
  );
  await page.getByRole("button", { name: /All enquiries 15/ }).waitFor();
  await button("Overview").click();
  await page.getByRole("button", { name: /Silent failures/ }).click();
  await page.locator(".list .item").nth(4).waitFor();
  assert.equal(await page.locator(".list .item").count(), 5);
  await button("Overview").click();
  await button("Workflow Success 12").waitFor();
  await page.mouse.move(0, 0);
  for (const [width, height] of [
    [1280, 800],
    [768, 970],
    [390, 844],
    [320, 760],
  ]) {
    await page.setViewportSize({ width, height });
    await fits();
    if (width === 390 || width === 1280) await shot("overview-" + width);
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.getByRole("button", { name: /All enquiries/ }).click();
  await page.locator(".list .item").nth(14).waitFor({ state: "attached" });
  await button("Preview change").waitFor();
}
