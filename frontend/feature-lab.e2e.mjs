import { review } from "./optimization.e2e.mjs";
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
      path: process.env.RELAY_SCREENSHOTS + "/features-" + name + ".png",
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
  await button("Install sample project").click();
  await page.getByLabel("Chat agent").waitFor();
  await button("Preview message").click();
  await button("Send to Gemini").click();
  await page.getByText(/Conversation memory · 1 selected/).click();
  await button("Exclude all").click();
  await page.getByText(/Conversation memory · 0 selected/).waitFor();
  await button("Use recent turns").click();
  await button("Start linked chat").click();
  await page.getByText(/Source conversation #.*1 inherited/).waitFor();
  await sizes("memory");
  await button("Agent studio").click();
  await button("Tools").click();
  await button("Run read").click();
  await page.locator("pre").filter({ hasText: "In transit" }).waitFor();
  await page
    .getByRole("combobox", { name: /Read tool/ })
    .selectOption("mcp_orders");
  assert.equal(await button("Run read").isDisabled(), true);
  await button("Discover MCP tools").click();
  await button("Approve this read").click();
  await button("Disable MCP read").waitFor();
  await button("Run read").click();
  await page.getByText(/Read #.*ok/).waitFor();
  await sizes("tools");
  await button("Try agent").click();
  await page
    .getByLabel("Input", { exact: true })
    .fill("Who handles my damaged parcel?");
  await page.getByText(/Let the agent choose reads/).click();
  await button("Choose with Gemini").click();
  await page.getByText(/Selection · ready/).waitFor();
  await page.getByLabel(/Save the inspected input/).check();
  await button("Inspect context").click();
  await button("Run agent").click();
  await page.getByText("Source reference").waitFor();
  await sizes("planner");
  await button("Compare").click();
  await page.getByLabel("Shared input").fill("Who handles my damaged parcel?");
  await page.getByLabel(/Save these inputs privately/).check();
  await button("Inspect both versions").click();
  await button("Run comparison with Gemini").click();
  await page
    .getByText(/Independent checks · #/)
    .nth(1)
    .waitFor();
  await sizes("pair");
  await review({ page, button, sizes });
  assert.deepEqual(issues, []);
  console.log(
    "PASS real MCP read, selection, linked chat and same-input comparison with controlled hosted responses",
  );
} catch (e) {
  await shot("failure");
  throw e;
} finally {
  await browser.close();
}
