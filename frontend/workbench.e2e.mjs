import assert from "node:assert/strict";
export async function testWorkbench({ page, button }) {
  page.setDefaultTimeout(10000);
  const shot = async (name) => {
    if (process.env.RELAY_SCREENSHOTS)
      await page.screenshot({
        animations: "disabled",
        path: process.env.RELAY_SCREENSHOTS + "/" + name + ".png",
      });
  };
  const sizes = async (name) => {
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 930 });
      const overflow = await page.evaluate(() =>
        [
          document.body,
          ...document.querySelectorAll(".workspace-page,.wb-main,.wb-card"),
        ]
          .filter((el) => el.scrollWidth > el.clientWidth + 2)
          .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
      );
      if (overflow.length) await shot(name + "-failed");
      assert.deepEqual(overflow, [], name + " " + width);
      if (width === 1440 || width === 390) await shot(name + "-" + width);
    }
    await page.setViewportSize({ width: 1440, height: 930 });
  };
  await page.setViewportSize({ width: 1440, height: 930 });
  await button("Knowledge base").click();
  await button("Add document").click();
  await page.getByLabel("Document title").fill("Dispatch guide");
  await page
    .getByLabel("Source text")
    .fill(
      "If a shipment arrives damaged, our dispatch desk collects a photo and the order ID. Report transit damage within five days.",
    );
  await button("Index document").click();
  await button("Archive document").waitFor();
  await page.getByLabel("Search knowledge").fill("transit damage");
  await button("Search").click();
  await page.getByText("1 matching passages").waitFor();
  await sizes("knowledge");
  await page
    .locator(".sidebar")
    .getByRole("button", { name: "Agent studio", exact: true })
    .click();
  await button("New agent").click();
  await page.getByLabel("Agent name").fill("Dispatch assistant");
  await page
    .getByLabel("System instructions")
    .fill(
      "Answer only from the support guide. Give a clear next step and cite the source.",
    );
  await page.getByLabel("Custom field").fill("team");
  await button("Add field").click();
  await page.getByLabel(/Search attached documents/).check();
  await page.getByLabel(/Dispatch guide/).check();
  await sizes("agent-studio");
  await button("Save agent").click();
  await button("Publish version").click();
  await button("Unpublish").waitFor();
  await page
    .getByLabel("Input", { exact: true })
    .fill("Who handles transit damage?");
  await button("Inspect context").click();
  assert.match(
    await page.locator(".wb pre").innerText(),
    /report transit damage/i,
  );
  await button("Run agent").click();
  await page.getByText("Source reference").waitFor();
  await sizes("agent-trial");
  await button("Compose").click();
  await page
    .getByLabel("System instructions")
    .fill("Cite the most relevant reference and give one short answer.");
  await button("Save version").click();
  await page.getByText("Dispatch assistant · v2", { exact: true }).waitFor();
  await button("Versions").click();
  await button("Publish v2").click();
  await button("Publish v1")
    .waitFor()
    .catch(async (error) => {
      await shot("versions-failure");
      throw error;
    });
  await button("Publish v1").click();
  await button("Publish v2").waitFor();
  await button("Trace explorer").click();
  await page
    .getByRole("button", { name: /Inspect run / })
    .first()
    .waitFor();
  await sizes("trace-explorer");
  await button("Flagged").click();
  await page.getByLabel("Review note").fill("Check the next version.");
  await button("Save review").click();
  await page.getByText(/^Flagged · /).waitFor();
  await button("Cost & usage").click();
  await page.getByText("Spend breakdown").waitFor();
  await sizes("trace-costs");
  await button("Review queue").click();
  await page.getByText("Human review").waitFor();
  await button("Agent lab traces").click();
  await button("Open Agent lab").waitFor();
}
