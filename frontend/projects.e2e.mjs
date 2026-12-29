import { testWorkbench } from "./workbench.e2e.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.RELAY_BROWSER || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 940 },
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page
    .goto(
      process.env.RELAY_URL +
        "/accounts/login/#pair=" +
        process.env.RELAY_TEST_PAIR,
    )
    .catch(() => {
      throw new Error("Private pairing failed");
    });
  await page
    .getByText("Build, test and run AI agents")
    .waitFor({ timeout: 10000 });
  const sidebar = page.locator(".sidebar .rail");
  assert.equal(await sidebar.getByRole("button").count(), 9);
  await button("All tools").click();
  assert.equal(await sidebar.getByRole("button").count(), 28);
  await button("Open Support desk").click();
  await page.getByText("Run and verify an AI task").waitFor();
  await page.getByLabel("Source text").fill("I was charged twice");
  await button("Inspect input").click();
  await page
    .getByRole("combobox", { name: "Judge model" })
    .selectOption("gemini-3.1-flash-lite");
  await page
    .getByLabel("Evaluation rubric")
    .fill("Check grounded recommendations.");
  await button("Run with Gemini").click();
  await page.getByText("Tokens in").waitFor();
  await button("Evaluate").click();
  await page.getByText("5 / 5").waitFor();
  await page.getByText("Gemini judge · gemini-3.1-flash-lite").waitFor();
  await button("Operate").click();
  await page.getByText(/Manual input has no external/).waitFor();
  for (const width of [1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    for (const tab of ["Build", "Observe", "Evaluate", "Operate"]) {
      await button(tab).click();
      assert.ok(
        await page.evaluate(() =>
          [
            document.body,
            ...document.querySelectorAll(".workspace-page,.pj-shell,.pj-card"),
          ].every((el) => el.scrollWidth <= el.clientWidth + 2),
        ),
        tab + " " + width,
      );
    }
  }
  page.on("response", (r) => {
    if (r.status() >= 400) console.error(new URL(r.url()).pathname, r.status());
  });
  await testWorkbench({ page, button }).catch(async (e) => {
    if (process.env.RELAY_SCREENSHOTS)
      await page.screenshot({
        path: process.env.RELAY_SCREENSHOTS + "/failure.png",
      });
    console.error(errors);
    throw e;
  });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
