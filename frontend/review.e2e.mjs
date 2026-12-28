import { chromium } from "playwright";
import assert from "node:assert/strict";

const url = new URL(process.env.RELAY_URL);
if (url.hostname !== "127.0.0.1" || !process.env.RELAY_REVIEWER_PASSWORD)
  throw Error("Use the team browser test runner.");
const browser = await chromium.launch({
  channel: process.env.RELAY_BROWSER || "chrome",
});
const errors = [];
const btn = (page, name) => page.getByRole("button", { name, exact: true });
async function signin(name, password) {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()]);
  });
  await page.goto(url.href);
  await page.getByLabel("Username").fill(name);
  await page.getByLabel("Password").fill(password);
  await btn(page, "Sign in").click();
  await btn(page, "Workflow Success 12").waitFor();
  return page;
}
const shot = async (page, name) => {
  if (process.env.RELAY_SCREENSHOTS)
    await page.screenshot({
      path: process.env.RELAY_SCREENSHOTS + "/" + name + ".png",
    });
};
try {
  const a = await signin("operator", process.env.RELAY_OPERATOR_PASSWORD);
  const b = await signin("reviewer", process.env.RELAY_REVIEWER_PASSWORD);
  await a.getByRole("button", { name: /All enquiries/ }).click();
  await btn(a, "Preview change").click();
  await a.getByText(/Waiting for a different account/).waitFor();
  assert.equal(await btn(a, "Approve & verify").count(), 0);
  await shot(a, "proposal");
  await btn(a, "Close review").click();
  await btn(b, "Approvals").click();
  await btn(b, "Open for review").click();
  await btn(b, "Review plan").click();
  await b
    .getByText(/Proposed by operator/)
    .first()
    .waitFor();
  await b
    .getByLabel("Review reason")
    .fill("Confirmed the branch and unassigned job.");
  await shot(b, "reviewer");
  await btn(b, "Approve & verify").click();
  await b.locator(".case .tag.verified").waitFor();
  await a.reload();
  await a.locator(".case .tag.verified").waitFor();
  await btn(a, "Timeline").click();
  await a
    .getByText(/Plan .* verified/)
    .first()
    .waitFor();
  await shot(a, "reviewed");
  assert.deepEqual(errors, []);
  console.log(
    "PASS independent signed-in proposal, approval, readback and durable evidence",
  );
} finally {
  await browser.close();
}
