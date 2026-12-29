import assert from "node:assert/strict";
import { testNavigation } from "./navigation.e2e.mjs";
import { testTour } from "./tour.e2e.mjs";
import { testClients } from "./developer.e2e.mjs";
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
      "If a shipment arrives damaged, our dispatch desk collects a photo and the order ID. Report transit damage within five days. Billing reviews duplicate charges with an invoice.",
    );
  await button("Index document").click();
  await button("Archive document").waitFor();
  await page.getByLabel("Search knowledge").fill("transit damage");
  await button("Search").click();
  await page.getByText("1 matching passage").waitFor();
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
  await button("Use variables").click();
  await button("Add tone and length").click();
  await page.getByLabel("tone value").fill("formal");
  await page.getByLabel("sentences value").fill("3");
  await page.getByText(/Use a formal tone in up to 3 sentences/).waitFor();
  await sizes("prompt-template");
  await button("Save version").click();
  await page.getByText("Dispatch assistant · v2", { exact: true }).waitFor();
  await button("Compare").click();
  await page.locator(".prompt-render ins").first().waitFor();
  await page.getByText("Latest v2 · Published v1").waitFor();
  await sizes("prompt-diff");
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
  await button("Datasets").click();
  await button("New dataset").click();
  await page.getByLabel("Dataset name").fill("Dispatch routing");
  await button("Load Fielddesk examples").click();
  await sizes("dataset-editor");
  await button("Save dataset").click();
  await button("Edit a copy").waitFor();
  await page
    .locator(".sidebar")
    .getByRole("button", { name: "Experiments", exact: true })
    .click();
  await button("Inspect matrix").click();
  await page.getByText("4 runs · up to 4 calls").waitFor();
  await sizes("experiment-setup");
  await button("Run experiment").click();
  await page.getByText("Complete · 4 / 4").waitFor({ timeout: 20000 });
  await page.getByText("2 matches").waitFor();
  await sizes("experiment-results");
  await page.getByLabel("Mismatches only").check();
  await page.getByRole("button", { name: /2. Duplicate billing/ }).click();
  await page
    .getByText("Field · team")
    .filter({ visible: true })
    .first()
    .waitFor();
  await sizes("experiment-misses");
  const download = page.waitForEvent("download");
  await button("Report JSON").click();
  assert.match((await download).suggestedFilename(), /relay-experiment-.*json/);
  await button("Review limits").click();
  await button("Check release").click();
  await page.getByText("Release blocked").waitFor();
  await sizes("release-blocked");
  await page.getByLabel("Min. matches (%)").fill("50");
  await button("Check release").click();
  await page.getByText("Passed limits").waitFor();
  page.once("dialog", (d) => d.accept());
  await button("Publish tested v2").click();
  await button("Release receipt").waitFor();
  const receipt = page.waitForEvent("download");
  await button("Release receipt").click();
  assert.match((await receipt).suggestedFilename(), /relay-release-.*json/);
  await button("Rescore saved answers").click();
  await page.getByLabel("Forbidden phrase").fill("damage");
  await page.getByLabel("Required document").fill("Dispatch guide");
  await button("Save and rescore").click();
  await page.getByText("0 matches", { exact: true }).waitFor();
  await page.getByText(/Rescored from #/).waitFor();
  await page.getByText("Cited document", { exact: true }).first().waitFor();
  await sizes("offline-rescore");
  await testClients({ page, button, sizes });
  await button("Fielddesk").click();
  await button("New request").click();
  await button("Invoice").click();
  await button("Load example").click();
  await button("Queue request").click();
  await button("Inspect request").click();
  await button("Process with Gemini").click();
  await button("Return and verify").waitFor();
  await sizes("intake-draft");
  await button("Approvals").click();
  await button("Review draft").click();
  await button("Return and verify").waitFor();
  page.once("dialog", (d) => d.accept());
  await button("Return and verify").click();
  await button("Receipt").waitFor();
  await sizes("intake-receipt");
  await button("Sync Fielddesk").click();
  await page.getByText("1 checked", { exact: true }).waitFor();
  await button("View handoff").click();
  await button("Read Fielddesk again").waitFor();
  await page
    .getByText(
      "The reviewed draft matches the original request and a checked run.",
      { exact: true },
    )
    .first()
    .waitFor();
  await sizes("fielddesk-outcome");
  await button("Open Fielddesk").click();
  await button("Receipt").waitFor();
  await button("Plugins").click();
  await button("Probe destination").click();
  await page
    .locator(".probe-row")
    .filter({ hasText: "Complete · 1 record" })
    .waitFor();
  await sizes("fielddesk-probe");
  await button("Connections").click();
  await button("Sync Fielddesk").waitFor();
  await button("Flow builder").click();
  await button("Preview path").click();
  await page.getByText("0 proposed local changes").waitFor();
  await button("Approvals").click();
  await button("View receipt").waitFor();
  await sizes("fielddesk-approvals");
  await button("Pipelines").click();
  await button("New pipeline").click();
  await page.getByLabel("Pipeline name").fill("Triage with a review");
  await page.getByLabel("Condition field").selectOption("team");
  await page.getByLabel("Expected value").fill("Dispatch");
  await sizes("pipeline-editor");
  await button("Save pipeline").click();
  await page.getByLabel("Pipeline input").fill("My parcel arrived damaged.");
  await button("Inspect pipeline").click();
  await button("Run pipeline").click();
  await button("Approve step").waitFor();
  await sizes("pipeline-checkpoint");
  await button("Approvals").click();
  await button("Review step").waitFor();
  await sizes("approval-checkpoint");
  await button("Review step").click();
  await button("Approve step").click();
  await button("Continue pipeline").click();
  await page.locator("code").filter({ hasText: "Complete · 2 / 2" }).waitFor();
  await sizes("pipeline-run");
  await button("Agent chat").click();
  const ask = async (question, count) => {
    await page.getByLabel("Message", { exact: true }).fill(question);
    await button("Preview message").click();
    await page
      .getByText(new RegExp("Context · " + count + " prior turn"))
      .waitFor();
    if (count) await sizes("chat-preview");
    await button("Send to Gemini").click();
    await button("Make test case").nth(count).waitFor();
  };
  await ask("My parcel arrived damaged. What now?", 0);
  await ask("When do I report transit damage?", 1);
  await sizes("agent-chat");
  await button("Trace & checks").last().click();
  await button("Make test case").last().click();
  await page
    .getByLabel("Expected fields", { exact: true })
    .fill('{"team":"Dispatch"}');
  await button("Save as dataset").click();
  await button("Compare versions").waitFor();
  await button("Archive").click();
  await button("Restore").click();
  await button("Archive").waitFor();
  const note = page
    .locator(".chat-exchange")
    .last()
    .locator("details.wb-passage")
    .first();
  await note.locator("summary").click();
  await note.getByRole("button", { name: /in Knowledge base/ }).click();
  const history = page.getByRole("region", { name: "Retrieval history" });
  await history.locator("article").first().waitFor();
  await page
    .locator('.source-passages [aria-current="true"]')
    .getByText(/within five days/)
    .waitFor();
  await history.getByRole("button", { name: /^Cited \d/ }).click();
  await history.locator(".is-cited").first().waitFor();
  await sizes("source-receipts");
  const jump = history.getByRole("button", { name: /Trace #/ }).first();
  const runId = (await jump.innerText()).match(/#(\d+)/)[1];
  await jump.click();
  await button("Inspect run " + runId).waitFor();
  await page
    .locator(".pj-card")
    .getByRole("button", { name: /in Knowledge base/ })
    .first()
    .click();
  await page.locator('.source-passages [aria-current="true"]').waitFor();
  await page
    .locator(".sidebar")
    .getByRole("button", { name: "Experiments", exact: true })
    .click();
  await button("Rescore saved answers").waitFor();
  await button("New experiment").click();
  await button("Inspect matrix").waitFor();
  await button("AI workspace").click();
  await page.getByText("Build, test and run AI agents").waitFor();
  await sizes("workspace-home");
  await page.setViewportSize({ width: 390, height: 900 });
  assert.ok(await button("Find a feature").locator("svg").first().isVisible());
  await page.setViewportSize({ width: 1440, height: 930 });
  await page.locator(".aw-chart button").first().click();
  await page.locator(".aw-selection").click();
  await page
    .getByRole("button", { name: /Inspect run / })
    .first()
    .waitFor();
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search features").fill("invoice");
  await page.keyboard.press("Enter");
  await page.getByText("Run and verify an AI task").waitFor();
  assert.equal(
    await button("Document intelligence").getAttribute("aria-pressed"),
    "true",
  );
  await testNavigation({ page, button });
  await testTour({ page, button, sizes });
}
