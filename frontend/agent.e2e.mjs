import assert from "node:assert/strict";
export async function testAgent({ page, button, shot, fits }) {
  await button("Ask Relay").click();
  await page.getByRole("dialog").getByText("LangGraph").waitFor();
  await shot("ask");
  await page
    .getByLabel("Question for Relay")
    .fill("Is it safe to retry ENQ-1052?");
  await button("Ask question").click();
  await page
    .locator(".finding")
    .filter({ hasText: "Hold the retry." })
    .waitFor();
  assert.equal(await page.locator(".finding").count(), 3);
  await page.locator(".tool-log summary").click();
  await page.locator(".tool-log").getByText("retry_guard").waitFor();
  await button("Open Agent lab").click();
  await page.locator(".agents-page").waitFor();
  await shot("agent-result");
  await button("New").click();
  await button("Run Silent failures").waitFor();
  await page.getByText("15 tools", { exact: true }).waitFor();
  await shot("agents");
  await button("Run Silent failures").click();
  await page.getByText(/5 workflow successes/).waitFor();
  await page.locator(".tool-log summary").click();
  const file = page.waitForEvent("download");
  await button("Export trace").click();
  assert.match((await file).suggestedFilename(), /relay-investigation/);
  await button("History").click();
  await page
    .locator(".agent-list button")
    .filter({ hasText: "Retry safety" })
    .click();
  await page
    .locator(".finding")
    .filter({ hasText: "Hold the retry." })
    .waitFor();
  await button("Set up Gemini").or(button("Gemini settings")).click();
  await page.locator(".key-modal[open]").waitFor();
  assert.equal(await page.locator(".key-modal[open] input").count(), 0);
  await button("Close Gemini settings").click();
  for (const width of [1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await fits();
    if (width === 390) await shot("agent-390");
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  await button("Open evidence ENQ-1052").first().click();
  await button("Preview change").waitFor();
  await page.keyboard.press("Control+j");
  await button("Close assistant").click();
  await page.getByRole("button", { name: /All enquiries/ }).click();
  await page.locator(".list .item").nth(14).waitFor({ state: "attached" });
  await button("Preview change").waitFor();
}
