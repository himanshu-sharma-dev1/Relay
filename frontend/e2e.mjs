import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.RELAY_URL || "http://127.0.0.1:8765";
const browser = await chromium.launch({
  channel: process.env.RELAY_BROWSER || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1380, height: 980 },
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()]);
  });
  await page.goto(base);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const shot = async (name) => {
    if (process.env.RELAY_SCREENSHOTS)
      await page.screenshot({
        path: process.env.RELAY_SCREENSHOTS + "/" + name + ".png",
        fullPage: true,
      });
  };
  await button("Preview change").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await shot("inbox");
  const simulate = page.getByLabel("Simulate a handoff");
  for (const [scenario, result] of [
    ["lost-response", "verified"],
    ["disconnected", "unknown"],
    ["duplicate-jobs", "duplicate"],
    ["unassigned", "mismatch"],
  ]) {
    await simulate.selectOption(scenario);
    await page.locator(".case .tag." + result).waitFor();
  }
  await button("Investigate").click();
  await page.getByText(/Confirm the intended desk/).waitFor();
  await page.reload();
  await button("Investigation").click();
  await page.getByText(/Confirm the intended desk/).waitFor();
  await button("Preview change").click();
  await page.getByLabel("Review reason").fill("Confirmed expected desk");
  await button("Approve & verify").click();
  await page.locator(".case .tag.verified").waitFor();
  await page.reload();
  await page.locator(".case .tag.verified").waitFor();
  await page.getByLabel("Search enquiries").fill("timeout");
  await page.locator(".case h2").getByText("Timeout after commit").waitFor();
  assert.equal(await button("Preview change").count(), 0);
  await page.getByLabel("Search enquiries").fill("disconnected");
  await page.locator(".case .tag.unknown").waitFor();
  await page.getByLabel("Search enquiries").fill("");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".list button").first().click();
  await button("All enquiries").waitFor();
  await shot("mobile");
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await button("All enquiries").click();
  page.once("dialog", (dialog) => dialog.accept());
  await button("Reset demo").click();
  await page
    .locator(".list button")
    .filter({ hasText: "No owner" })
    .locator(".mismatch")
    .waitFor();
  await page.locator(".list button").filter({ hasText: "No owner" }).click();
  await button("Preview change").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS investigation, sandbox recovery, reload, filtering, unknown state, mobile and reset",
  );
} finally {
  await browser.close();
}
