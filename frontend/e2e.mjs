import { testFlows } from "./flows.e2e.mjs";
import { testAgent } from "./agent.e2e.mjs";
import { testControl } from "./control.e2e.mjs";
import { testOverview } from "./overview.e2e.mjs";
import { testStudio } from "./studio.e2e.mjs";
import { testPlugins } from "./plugins.e2e.mjs";
import { testOperations } from "./operations.e2e.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.RELAY_URL || "http://127.0.0.1:8765";
const browser = await chromium.launch({
  channel: process.env.RELAY_BROWSER || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 950 },
  });
  page.setDefaultTimeout(20000);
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
  const fits = async () => {
    assert.ok(
      await page.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          Array.from(
            document.querySelectorAll(
              ".case,.desk,.case-scroll,.queue,.workspace-page,.top",
            ),
          )
            .filter((el) => el.clientWidth)
            .every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
    );
  };
  await testControl({ page, button, shot, fits });
  await testOverview({ page, button, shot, fits });
  await button("Preview change").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await shot("inbox");
  await fits();
  await testAgent({ page, button, shot, fits });
  await testFlows({ page, button, shot, fits });
  await testStudio({ page, button, shot, fits });
  await testPlugins({ page, button, shot, fits });
  await testOperations({ page, button, shot, fits });
  await page.locator(".route .stop").first().click();
  await page.getByText("Source record").waitFor();
  await page.locator(".route .stop").nth(1).click();
  await page.getByText("Automation attempts").waitFor();
  await button("Evidence").click();
  await button("Assign to me").click();
  await button("Release").click();
  await button("Assign to me").waitFor();
  await button("Timeline").click();
  await page.getByLabel("Operator note").fill("Checked routing evidence");
  await button("Add note").click();
  await page.getByText(/Note · Checked routing evidence/).waitFor();
  await button("Light theme").click();
  await shot("light");
  await button("Dark theme").click();
  await page.keyboard.press("/");
  await page.locator(".search input:focus").waitFor({ timeout: 2500 });
  assert.ok(
    await page
      .getByLabel("Search enquiries")
      .evaluate((el) => el === document.activeElement),
  );
  await page.getByLabel("Search enquiries").blur();
  await button("Insights").click();
  await page.getByText("Handoff outcomes").waitFor();
  await fits();
  await shot("insights");
  await button("Filter Mismatch").click();
  await page.locator(".case .tag.mismatch").waitFor();
  await page
    .locator(".list .item:not(:has(.tag.mismatch))")
    .first()
    .waitFor({ state: "detached" });
  await button("Connections").click();
  await page.getByText("Destination reads").waitFor();
  await shot("connections");
  if (process.env.RELAY_TEST_LAB) {
    await button("Run handoff").click();
    await page.locator(".case h2").getByText("N8n unassigned").waitFor();
    await page.locator(".case .tag.mismatch").waitFor();
    await shot("n8n");
    await button("Preview change").click();
    await page.getByLabel("Review reason").fill("Confirm lab ownership");
    await button("Approve & verify").click();
    await page.locator(".case .tag.verified").waitFor();
    await page.getByText(/verified by read-back/).waitFor();
    await shot("readback");
  }
  await page.getByRole("button", { name: /All enquiries/ }).click();
  await page.locator(".list .unknown").first().waitFor();
  await page.locator(".list .item").filter({ hasText: "No owner" }).click();
  await button("Preview change").waitFor();
  await page.setViewportSize({ width: 768, height: 1024 });
  await fits();
  await shot("tablet");
  await page.setViewportSize({ width: 1280, height: 740 });
  await fits();
  await shot("laptop");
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
  if (process.env.RELAY_TEST_AI) {
    await page.locator(".draft").waitFor();
  }
  await shot("investigation");
  await page.reload();
  await button("Investigation").click();
  await page.getByText(/Confirm the intended desk/).waitFor();
  await button("Preview change").click();
  await page.getByLabel("Review reason").fill("Confirmed expected desk");
  await shot("plan");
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
  await fits();
  await page.setViewportSize({ width: 320, height: 700 });
  await fits();
  await page.setViewportSize({ width: 390, height: 844 });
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
  if (await button("Compare CSVs").count()) {
    await button("All enquiries").click();
    await button("Compare CSVs").click();
    await shot("compare");
    await page
      .locator("input[name=source]")
      .setInputFiles("public/enquiries.csv");
    await page.locator("input[name=crm]").setInputFiles("public/jobs.csv");
    await page.locator("input[name=asOf]").fill("2025-02-04T12:00");
    await page.locator("input[name=complete]").check();
    await page.getByText("3 of 4 enquiries have matching jobs").waitFor();
    await button("Run comparison").click();
    await page.locator(".list button").filter({ hasText: "REQ-102" }).click();
    await page.locator(".case .tag.mismatch").waitFor();
    assert.equal(await button("Preview change").count(), 0);
    await button("Investigate").click();
    await page.getByText(/Confirm the intended desk/).waitFor();
    if (process.env.RELAY_TEST_AI) await page.locator(".draft").waitFor();
    await button("Remove import").click();
    await button("Delete and return to demo").click();
    await button("Reset demo").waitFor();
    await page.setViewportSize({ width: 1440, height: 950 });
    await button("Compare CSVs").click();
    const csv = (name, body) => ({
      name,
      mimeType: "text/csv",
      buffer: Buffer.from(body),
    });
    await page
      .locator("input[name=source]")
      .setInputFiles(
        csv(
          "form.csv",
          "Timestamp,Region,Inquiry ID,Email\n2025-02-01T12:00Z,East,K99,private@example.invalid",
        ),
      );
    await page
      .locator("input[name=crm]")
      .setInputFiles(
        csv(
          "deals.csv",
          "Deal ID,Team,Request ID,Deal owner\nD9,East,K99,NameHidden",
        ),
      );
    await page.getByLabel("Enquiries branch").selectOption("1");
    await page.locator("input[name=asOf]").fill("2025-02-04T12:00");
    await page.locator("input[name=complete]").check();
    await page.getByText("1 of 1 enquiries have matching jobs").waitFor();
    await shot("mapping");
    const request = page.waitForRequest((r) =>
      r.url().endsWith("/api/v1/import"),
    );
    await button("Run comparison").click();
    const body = (await request).postData();
    assert.ok(
      !body.includes("NameHidden") && !body.includes("private@example"),
    );
    await page.locator(".case .tag.verified").waitFor();
    await button("Remove import").click();
    await button("Delete and return to demo").click();
    await button("Reset demo").waitFor();
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS investigation, sandbox recovery, reload, filtering, unknown state, mobile and reset",
  );
} finally {
  await browser.close();
}
