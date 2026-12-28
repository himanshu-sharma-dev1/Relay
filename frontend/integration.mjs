import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = new URL(process.env.RELAY_URL || "http://127.0.0.1:8767");
if (!["127.0.0.1", "localhost"].includes(base.hostname))
  throw Error("Use an isolated local test deployment");
const browser = await chromium.launch({
  channel: process.env.RELAY_BROWSER || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  });
  const shot = async (name) =>
    process.env.RELAY_SCREENSHOTS &&
    page.screenshot({
      path: process.env.RELAY_SCREENSHOTS + "/" + name + ".png",
    });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base.href);
  await page.getByRole("heading", { name: "Sign in" }).waitFor();
  await shot("signin");
  await page.getByLabel("Username").fill(process.env.RELAY_LOGIN);
  await page.getByLabel("Password").fill(process.env.RELAY_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Sign out" }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Reset demo" }).count(),
    0,
  );
  assert.equal(
    await page.getByRole("button", { name: "Compare CSVs" }).count(),
    0,
  );
  if (process.env.RELAY_EXPECT_ID) {
    await page.getByRole("button", { name: /All enquiries/ }).click();
    await page.getByLabel("Search enquiries").fill(process.env.RELAY_EXPECT_ID);
    await page
      .locator(".case-top code")
      .filter({ hasText: process.env.RELAY_EXPECT_ID })
      .waitFor();
    await page.locator(".case .tag.verified").waitFor();
    const revision = await page.locator(".sub code").innerText();
    await page.getByRole("button", { name: "Read CRM again" }).click();
    await page
      .locator(".sub code")
      .filter({ hasText: revision })
      .waitFor({ state: "detached" });
    await page.locator(".case .tag.verified").waitFor();
    await shot("authenticated");
    await page.getByRole("button", { name: "Timeline" }).click();
    await page.getByText("Submitted", { exact: true }).waitFor();
    await page.getByText("Success", { exact: true }).first().waitFor();
  }
  await page.getByRole("button", { name: "Connections", exact: true }).click();
  await page.getByText("Signing key configured").waitFor();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("heading", { name: "Sign in" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS authenticated workspace, permissions, live status, sign out",
  );
} finally {
  await browser.close();
}
