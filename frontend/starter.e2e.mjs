import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.RELAY_BROWSER || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 950 },
  });
  page.setDefaultTimeout(9000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const issues = [];
  page.on("pageerror", (err) => issues.push(err.message));
  await page
    .goto(
      process.env.RELAY_URL +
        "/accounts/login/#pair=" +
        process.env.RELAY_TEST_PAIR,
    )
    .catch(() => {
      throw new Error("Private pairing failed");
    });
  await button("Install sample project").waitFor();
  for (const width of [390, 768, 320, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    assert.ok(
      await page.evaluate(() =>
        [
          document.body,
          ...document.querySelectorAll(".workspace-page,.aw-starter"),
        ].every((n) => n.scrollWidth <= n.clientWidth + 1),
      ),
    );
    if (process.env.RELAY_SCREENSHOTS && width !== 320)
      await page.screenshot({
        path: process.env.RELAY_SCREENSHOTS + "/starter-" + width + ".png",
      });
  }
  await button("Install sample project").click();
  await page.getByLabel("Chat agent").waitFor();
  assert.match(
    await page.getByLabel("Chat agent").locator("option:checked").innerText(),
    /Fielddesk copilot · v2/,
  );
  assert.match(
    await page.getByLabel("Message", { exact: true }).inputValue(),
    /parcel arrived damaged/,
  );
  await button("Preview message").click();
  await page.locator("details pre").filter({ hasText: "five days" }).waitFor();
  await button("Experiments").click();
  await button("Inspect matrix").click();
  await page.getByText("4 runs · up to 4 calls").waitFor();
  for (const [select, version] of [
    ["Baseline", 1],
    ["Candidate", 2],
  ])
    assert.equal(
      await page
        .getByLabel(select, { exact: true })
        .locator("option:checked")
        .innerText(),
      "Fielddesk copilot · v" + version,
    );
  await button("All tools").click();
  await button("Pipelines").click();
  await page
    .getByLabel("Pipeline input")
    .fill("My parcel arrived damaged yesterday.");
  await button("Inspect pipeline").click();
  await button("Run pipeline").waitFor();
  await button("Agent studio").click();
  await button("Chat with v2").click();
  await page.getByLabel("Chat agent").waitFor();
  assert.match(
    await page.getByLabel("Chat agent").locator("option:checked").innerText(),
    /Fielddesk copilot · v2/,
  );
  await button("Agent studio").click();
  await button("Compare").click();
  await button("Swap sides").click();
  await button("Test these versions").click();
  await button("Inspect matrix").waitFor();
  assert.equal(
    await page
      .getByLabel("Baseline", { exact: true })
      .locator("option:checked")
      .innerText(),
    "Fielddesk copilot · v2",
  );
  assert.equal(
    await page
      .getByLabel("Candidate", { exact: true })
      .locator("option:checked")
      .innerText(),
    "Fielddesk copilot · v1",
  );
  await button("Fielddesk").click();
  await button("Load four examples").click();
  await page.getByText("4 examples added. Existing files kept.").waitFor();
  await button("Make test case").click();
  await page.getByLabel("Dataset name").waitFor();
  assert.equal(await page.getByLabel("Expected verdict").inputValue(), "hold");
  assert.equal(
    JSON.parse(await page.getByLabel("Expected JSON fields").inputValue())
      .total,
    27500,
  );
  await button("Save dataset").click();
  await button("Test this dataset").click();
  await button("Create matching agent").click();
  assert.equal(
    await page.getByLabel("Agent name").inputValue(),
    "Invoice reader",
  );
  await button("Save agent").click();
  await button("Test on this dataset").click();
  await button("Inspect matrix").click();
  await page.getByText(/1 runs? · up to 1 calls?/).waitFor();
  if (process.env.RELAY_SCREENSHOTS)
    await page.screenshot({
      path: process.env.RELAY_SCREENSHOTS + "/invoice-case-matrix.png",
    });
  await button("Scenario studio").click();
  await button("Capture returns").click();
  await page.getByText("4 of 4 passed").waitFor();
  assert.equal(await page.locator("button.suite-line").count(), 4);
  await page.getByLabel("Suite name").fill("Training returns");
  await button("Save suite").click();
  await page.getByText("Saved Training returns · v1").waitFor();
  await button("AI workspace").click();
  await button("Scenario studio").click();
  const collection = page.getByLabel("Test collection");
  await collection
    .locator("option:checked")
    .filter({ hasText: "Training returns · v1" })
    .waitFor({ state: "attached" });
  await collection.selectOption("");
  await page.reload();
  await collection
    .locator("option:checked")
    .filter({ hasText: "Relay examples" })
    .waitFor({ state: "attached" });
  await page
    .getByLabel("Test collection")
    .selectOption({ label: "Training returns · v1" });
  await page.waitForURL((url) =>
    url.searchParams.get("focus")?.startsWith("suite-"),
  );
  await page.reload();
  await collection
    .locator("option:checked")
    .filter({ hasText: "Training returns · v1" })
    .waitFor({ state: "attached" });
  await button("Run suite").click();
  await page.getByText("4 of 4 passed").waitFor();
  assert.deepEqual(issues, []);
} finally {
  await browser.close();
}
