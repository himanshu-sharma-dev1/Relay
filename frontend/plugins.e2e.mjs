import assert from "node:assert/strict";

export async function testPlugins({ page, button, shot, fits }) {
  await button("Plugins").click();
  await button("GitHub Issues").waitFor();
  if (process.env.RELAY_TEST_LAB) {
    await button("n8n").click();
    await button("Check services").click();
    await page.locator(".probe-row").nth(1).waitFor();
    assert.equal(
      await page.locator(".probe-row").filter({ hasText: "Reachable" }).count(),
      2,
    );
    await shot("plugins");
  }
  const query = page.getByLabel("Search plugins");
  await query.fill("postgres");
  await button("PostgreSQL").click();
  await page.getByText("Set up PostgreSQL").waitFor();
  await fits();
  await query.fill("");
  await page
    .getByLabel("Plugin category")
    .selectOption({ label: "Destination" });
  await button("Python SDK").click();
  const download = page.waitForEvent("download");
  await page.getByText("Download example reader").click();
  assert.equal((await download).suggestedFilename(), "local_feed.py");
  await page.setViewportSize({ width: 390, height: 844 });
  await button("All plugins").click();
  await button("Airtable").click();
  await page.getByText("Set up Airtable").waitFor();
  await fits();
  await shot("mobile-plugins");
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.getByRole("button", { name: /All enquiries/ }).click();
  await button("Preview change").waitFor();
}
