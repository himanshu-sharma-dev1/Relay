import assert from "node:assert/strict";

// Exercise ordinary navigation separately from the walkthrough's explicit targets.
export async function testNavigation({ page, button }) {
  const rail = page.locator(".sidebar .rail");
  const open = async (name) =>
    rail.getByRole("button", { name, exact: true }).click();
  const stored = (key) => new URL(page.url()).searchParams.get(key);
  const inMain = page.locator("main");
  const writes = [];
  function record(request) {
    if (request.method() !== "GET" && request.url().includes("/api/v1/"))
      writes.push(new URL(request.url()).pathname);
  }
  page.on("request", record);
  await open("AI workspace");
  await button("Essentials").click();
  await page.getByLabel("History task").selectOption("invoice");
  await page.locator(".aw-chart button").first().waitFor();
  await page.locator(".aw-selection").click();
  await page.getByLabel("Trace task").waitFor();
  assert.equal(await page.getByLabel("Trace task").inputValue(), "invoice");
  assert.equal(stored("task"), "invoice");
  const run = stored("focus");
  assert.ok(run);
  await page.reload();
  assert.equal(
    await button("Inspect run " + run).getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await rail.getByRole("button").count(), 9);
  await button("Project result").click();
  await inMain.getByRole("button", { name: "Open trace #" + run }).waitFor();
  await button("Evaluate").click();
  await page.reload();
  await inMain.getByText("Independent checks · #" + run).waitFor();
  await button("Open trace #" + run).click();
  await button("Cost & usage").click();
  assert.equal(await page.getByLabel("Trace task").inputValue(), "invoice");
  await button("Clear").click();
  await page.getByLabel("Trace task").waitFor();
  assert.equal(await page.getByLabel("Trace task").inputValue(), "");
  await open("AI workspace");
  await page.getByRole("button", { name: /^Resume chat/ }).click();
  await button("Make test case").first().waitFor();
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search features").fill("pipelines");
  await page.keyboard.press("Enter");
  await button("Run history").click();
  await inMain
    .locator("code")
    .filter({ hasText: "Complete · 2 / 2" })
    .waitFor();
  assert.equal(await rail.getByRole("button").count(), 10);
  assert.equal(
    await rail.locator('[aria-pressed="true"]').innerText(),
    "Pipelines",
  );
  await page.reload();
  await inMain
    .locator("code")
    .filter({ hasText: "Complete · 2 / 2" })
    .waitFor();
  await page.setViewportSize({ width: 390, height: 850 });
  await button("Open navigation").click();
  await button("All tools").click();
  await page
    .locator(".drawer .rail")
    .getByRole("button", { name: "Fielddesk", exact: true })
    .click();
  await button("Receipt").waitFor();
  await page.setViewportSize({ width: 1440, height: 930 });
  assert.equal(await rail.getByRole("button").count(), 28);
  await open("AI workspace");
  await page.getByRole("button", { name: /^View receipt/ }).click();
  await button("Receipt").waitFor();
  await open("AI workspace");
  await page.getByRole("button", { name: /API request/ }).click();
  await page.getByText("1 receipt read", { exact: true }).waitFor();
  await inMain
    .getByRole("button", { name: /^Trace #/ })
    .first()
    .click();
  await inMain.getByRole("button", { name: /^API request #/ }).click();
  await button("Show all requests").waitFor();
  await page.reload();
  await button("Show all requests").waitFor();
  await open("AI workspace");
  await page.getByRole("button", { name: /app traces.*Inspect spans/ }).click();
  await button("Export spans").waitFor();

  let release;
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/v1/registry",
    async (route) => {
      await hold;
      await route.fulfill({
        status: 503,
        json: { detail: "Registry unavailable" },
      });
    },
    { times: 1 },
  );
  await open("Agent chat");
  await inMain.getByText("Loading Agent chat…").waitFor();
  assert.equal(
    await inMain.getByText("Create your first chat assistant").count(),
    0,
  );
  release();
  await inMain.getByText("Registry unavailable").waitFor();
  await button("Try again").click();
  await page.getByRole("button", { name: /^Resume last chat/ }).waitFor();
  await open("Fielddesk");
  await button("Receipt").waitFor();
  await page.goto(
    new URL("/?view=fielddesk&focus=missing-record", page.url()).href,
  );
  await page.getByText("Request unavailable").waitFor();
  assert.equal(await button("Receipt").count(), 0);
  await button("Show available requests").click();
  await button("Receipt").waitFor();
  page.off("request", record);
  assert.deepEqual(writes, []);
}
