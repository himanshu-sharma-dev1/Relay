import assert from "node:assert/strict";

// Exercise the same route list a user sees. Reading an entry must never invoke a model.
export async function testTour({ page, button, sizes }) {
  const errors = [];
  const onResponse = (r) => {
    if (r.status() >= 400) errors.push([r.status(), new URL(r.url()).pathname]);
  };
  page.on("response", onResponse);
  const nav = page.locator(".sidebar .rail");
  const total = await nav.getByRole("button").count();
  assert.ok(total >= 28);
  await button("AI workspace").click();
  await button("Take a tour").click();
  await sizes("tour-choices");
  await button("Explore every screen").click();
  const bar = page.getByRole("region", { name: "Walkthrough controls" });
  const steps = bar.getByLabel("Go to step");
  await steps.waitFor();
  const count = await steps.locator("option").count();
  const seen = new Set();
  for (let index = 0; index < count; index++) {
    await bar.waitFor();
    await page.waitForFunction(
      (i) => document.querySelector(".walk-head select")?.selectedIndex === i,
      index,
    );
    await page
      .locator("main > :not(.walk-bar):not(.empty):not(.notice)")
      .first()
      .waitFor({ state: "attached" });
    const active = nav.locator('button[aria-pressed="true"]');
    await active.waitFor({ state: "attached" });
    const label = (await active.innerText()).replace(/\d+$/, "").trim();
    seen.add(label);
    if (label === "Knowledge base")
      await page.locator('.source-passages [aria-current="true"]').waitFor();
    if (label === "Agent chat")
      await button("Make test case").first().waitFor();
    if (label === "Experiments")
      await button("Rescore saved answers").waitFor();
    if (label === "Pipelines")
      await page
        .locator("code")
        .filter({ hasText: "Complete · 2 / 2" })
        .waitFor();
    if (label === "Approvals") await button("View receipt").waitFor();
    if (label === "All enquiries") await button("Open Fielddesk").waitFor();
    if (label === "Team access")
      await page.getByText("Members", { exact: false }).first().waitFor();
    if (label === "Connections") await button("Sync Fielddesk").waitFor();
    if (label === "Plugins") await button("Probe destination").waitFor();
    if (label === "Flow builder") await button("Preview path").waitFor();
    if (label === "Fielddesk") {
      await button("Receipt").waitFor();
      await sizes("tour-source");
    }
    assert.equal(await page.locator('main > [role="alert"]').count(), 0, label);
    await bar
      .getByRole("button", {
        name: index === count - 1 ? "Finish tour" : "Next step",
      })
      .click();
  }
  await bar.waitFor({ state: "detached" });
  assert.equal(seen.size, total, JSON.stringify([...seen]));
  assert.deepEqual(errors, []);
  page.off("response", onResponse);
}
