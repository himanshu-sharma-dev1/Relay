import { chromium } from "playwright";
import assert from "node:assert/strict";
const url = new URL(process.env.RELAY_URL);
if (url.hostname !== "127.0.0.1" || !process.env.RELAY_TEST_LOGIN)
  throw Error("Use the isolated Django browser test.");
const browser = await chromium.launch({
  channel: process.env.RELAY_BROWSER || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 950 },
  });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status());
  });
  const b = (name) => page.getByRole("button", { name, exact: true });
  await page.goto(url.href);
  await page.getByLabel("Username").fill(process.env.RELAY_TEST_LOGIN);
  await page.getByLabel("Password").fill(process.env.RELAY_TEST_PASSWORD);
  await b("Sign in").click();
  await b("Build monitor").click();
  await b("Connect repository").click();
  await page.getByLabel("Repository", { exact: true }).fill("orchard/relay");
  await b("Fetch workflow runs").click();
  await b("Inspect run #18").click();
  await b("Read jobs").click();
  await page.locator(".failure-spot").getByText("verify → Compile").waitFor();
  await b("Pin run #18").click();
  await b("Inspect run #19").click();
  await page.getByText("Same duration").waitFor();
  await b("Failed").click();
  await b("Inspect run #18").click();
  await page.getByLabel("Build review note").fill("Check compiler version");
  await b("Save review").click();
  await page.getByText("Last review by manager").waitFor();
  await b("Reviewed").click();
  assert.equal(await page.locator(".run-row").count(), 1);
  const download = page.waitForEvent("download");
  await b("Export builds").click();
  assert.equal((await download).suggestedFilename(), "relay-builds.csv");
  await b("Sync runs").click();
  await b("Auto sync").click();
  await b("Auto · 2 min").click();
  for (const width of [1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 840 });
    // A stacked inspector can fit the viewport while hiding the selected run.
    const list = await page.locator(".build-runs").boundingBox();
    const panel = await page.locator(".run-side").boundingBox();
    assert.ok(list && panel);
    if (width >= 760) {
      assert.ok(
        panel.x >= list.x + list.width - 1,
        `Inspector should sit beside the list at ${width}px`,
      );
    } else {
      assert.ok(
        panel.y >= list.y + list.height - 1,
        `Inspector should follow the list at ${width}px`,
      );
    }
    assert.ok(
      await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            ".workspace-page,.runs-table,.build-body,.build-detail,.build-filters",
          ),
        ].every((e) => e.clientWidth >= e.scrollWidth - 1),
      ),
    );
  }
  await page.reload();
  await page.getByText("Last review by manager").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS GitHub monitor with recorded HTTP shape, local review, comparison, export and mobile",
  );
} finally {
  await browser.close();
}
