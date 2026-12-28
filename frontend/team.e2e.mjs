import { chromium } from "playwright";
import assert from "node:assert/strict";

const url = new URL(process.env.RELAY_URL);
if (url.hostname !== "127.0.0.1" || !process.env.RELAY_TEST_LOGIN)
  throw Error("Run tests.browser_team in Django's disposable database.");
const browser = await chromium.launch({
  channel: process.env.RELAY_BROWSER || "chrome",
});
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 950 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push([r.url(), r.status()]);
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const shot = async (name) => {
    if (process.env.RELAY_SCREENSHOTS)
      await page.screenshot({
        path: process.env.RELAY_SCREENSHOTS + "/" + name + ".png",
      });
  };
  await page.goto(url.href);
  await page.getByLabel("Username").fill(process.env.RELAY_TEST_LOGIN);
  await page.getByLabel("Password").fill(process.env.RELAY_TEST_PASSWORD);
  await button("Sign in").click();
  // A manager can switch tabs before the membership request has returned.
  let unblock;
  const waiting = new Promise((resolve) => {
    unblock = resolve;
  });
  await page.route(
    "**/api/v1/team",
    async (route) => {
      await waiting;
      await route.continue();
    },
    { times: 1 },
  );
  await button("Team access").click();
  await button("Add member").waitFor();
  assert.equal(await button("Add member").isDisabled(), true);
  unblock();
  await button("Add member").click();
  await page.getByLabel("Existing username").fill("dispatcher");
  await page.getByLabel("Workspace role").selectOption("operator");
  await button("Grant access").click();
  await button("Edit role for dispatcher").waitFor();
  await shot("team");
  await button("Edit role for dispatcher").click();
  await page.getByLabel("Workspace role").selectOption("viewer");
  await button("Change role").click();
  await page
    .locator(".person")
    .filter({ hasText: "dispatcher" })
    .getByText("Viewer")
    .waitFor();
  await button("Suspend").click();
  await button("Suspend access").click();
  await button("Restore").click();
  await button("Restore access").click();
  await button("Suspend").waitFor();
  const office = page.url();
  await button("Switch workspace").click();
  await shot("switcher");
  await page.getByRole("button", { name: /West desk/ }).click();
  await page
    .locator(".sidebar .workspace b")
    .filter({ hasText: "West desk" })
    .waitFor();
  await button("Team access").click();
  await page.locator(".person").filter({ hasText: "case-lead" }).waitFor();
  assert.equal(await button("Add member").count(), 0);
  assert.equal(await page.getByText("dispatcher").count(), 0);
  const second = await page.context().newPage();
  await second.goto(office);
  await second
    .getByRole("button", { name: "Add member" })
    .waitFor({ timeout: 5000 });
  await page.reload();
  await page
    .locator(".sidebar .workspace b")
    .filter({ hasText: "West desk" })
    .waitFor();
  await second.close();
  await button("Sign out").click();
  await button("Sign in").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS multi-workspace login, grants, role updates, suspension, restoration, tab isolation and sign out",
  );
} finally {
  await browser.close();
}
