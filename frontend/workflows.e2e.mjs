import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.RELAY_BROWSER || "chrome",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
const button = (name) => page.getByRole("button", { name, exact: true });
const issues = [];
page.on("pageerror", (e) => issues.push(e.message));
page.on("response", (r) => {
  if (r.status() >= 400) console.error(new URL(r.url()).pathname, r.status());
});
page.setDefaultTimeout(10000);
async function shot(name) {
  if (process.env.RELAY_SCREENSHOTS)
    await page.screenshot({
      animations: "disabled",
      path: process.env.RELAY_SCREENSHOTS + "/automation-" + name + ".png",
    });
}
async function sizes(name) {
  for (const width of [390, 768, 320, 1440]) {
    await page.setViewportSize({ width, height: 940 });
    const overflow = await page.evaluate(() =>
      [
        document.body,
        ...document.querySelectorAll(".workspace-page,.wb-main,.wb-card"),
      ]
        .filter((n) => n.scrollWidth > n.clientWidth + 2)
        .map((n) => [n.className, n.scrollWidth, n.clientWidth]),
    );
    assert.deepEqual(overflow, [], name + " " + width);
    if (width !== 320) await shot(name + "-" + width);
  }
}
try {
  await page
    .goto(
      process.env.RELAY_URL +
        "/accounts/login/#pair=" +
        process.env.RELAY_TEST_PAIR,
    )
    .catch(() => {
      throw new Error("Pairing failed");
    });
  await button("Install sample project").waitFor();
  const visit = async (pageName, focus = "") =>
    page.goto(process.env.RELAY_URL + "/?view=" + pageName + "&focus=" + focus);
  const choose = (name) =>
    page
      .getByLabel("Workflow template", { exact: true })
      .selectOption({ label: name });
  await visit("flows");
  await button("AI workflows").click();
  await page.locator(".wf-tile").first().waitFor();
  await page.getByLabel("Edit step").selectOption("route");
  await sizes("design");
  await button("Save workflow").click();
  await button("Inspect workflow").click();
  await button("Start workflow").click();
  await page.getByText("Approval needed").waitFor();
  await sizes("review");
  await visit("approvals");
  await button("Review workflow").click();
  await button("Approve step").click();
  await page.getByText("Workflow completed").waitFor();
  await button("All runs").click();
  await button("Design").click();
  await choose("Verify an n8n handoff");
  await button("Save workflow").click();
  await button("Check services").click();
  await page.getByText("n8n reachable · CRM reachable").waitFor();
  await button("Inspect workflow").click();
  await button("Start workflow").click();
  await button("Approve step").click();
  await page.getByText("CRM receipt verified").waitFor();
  await page.getByRole("button", { name: /Verify CRM/ }).click();
  await page.getByText(/"job_id": "job-LAB-/).waitFor();
  await sizes("receipt");
  await button("Open handoff").click();
  await page.waitForURL(/id=\d+&q=LAB-/);
  await visit("flows", "work");
  await choose("Invoice guard");
  await button("Save workflow").click();
  await button("Inspect workflow").click();
  await button("Start workflow").click();
  await button("Inspect step input").click();
  await button("Run model step").click();
  await page.getByText("Workflow held", { exact: true }).waitFor();
  await page.getByRole("button", { name: /Gemini task.*generate/ }).click();
  await page.getByRole("button", { name: /Open trace #/ }).click();
  await page.getByRole("button", { name: /Workflow run #/ }).click();
  await page.getByText("Workflow held", { exact: true }).waitFor();
  await sizes("held");
  await button("Design").click();
  await choose("Scheduled check");
  await button("Save workflow").click();
  await button("Triggers").click();
  await button("Enable schedule").click();
  await page.getByRole("button", { name: /Disable #/ }).click();
  await page.getByText("Trigger disabled.").waitFor();
  assert.deepEqual(issues, []);
  console.log(
    "PASS workflow canvas, decision queue, dispatch, receipt, failed invoice, linked trace and schedule",
  );
} catch (e) {
  await shot("failure");
  throw e;
} finally {
  await browser.close();
}
