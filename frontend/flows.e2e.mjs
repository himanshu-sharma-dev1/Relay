import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

export async function testFlows({ page, button, shot, fits }) {
  const flow = page.locator(".builder");
  const sample = page.locator('select[aria-label="Test enquiry"]');
  const board = async () => {
    const data = await page.request.get(
      new URL("/api/v1/board", page.url()).href,
    );
    assert.equal(data.status(), 200);
    return (await data.json()).items.find((i) => i.key === "ENQ-1052");
  };
  await button("Flow builder").click();
  const node = (id) => flow.locator('.react-flow__node[data-id="' + id + '"]');
  const tab = (name) =>
    flow.locator(".flow-tabs").getByRole("button", { name, exact: true });
  const links = flow.locator(".react-flow__edge-path");
  await links.nth(4).waitFor({ state: "attached" });
  assert.ok(
    await links.evaluateAll((paths) =>
      paths.every(
        (path) =>
          path.getTotalLength() > 0 &&
          path.ownerSVGElement.getBoundingClientRect().width > 0,
      ),
    ),
  );
  await button("Preview path").click();
  await button("Review changes").waitFor();
  await flow.locator(".flow-step.used").nth(3).waitFor();
  await shot("flows");
  await sample.selectOption({ label: "ENQ-1040 · Verified" });
  await button("Preview path").click();
  await flow.getByText("0 proposed local changes").waitFor();
  assert.equal(await button("Review changes").count(), 0);
  await sample.selectOption({ label: "ENQ-1052 · Mismatch" });
  await node("gate").click();
  await button("Insert after this node").click();
  await button("Insert Add tag").click();
  await page.getByLabel("Add tag", { exact: true }).fill("Dispatch");
  await button("Undo").click();
  await button("Redo").click();
  await flow.getByText("Dispatch", { exact: true }).waitFor();
  await page.getByLabel("Flow name").fill("Escalate missing owners");
  await button("Save flow").click();
  await flow.getByText("Saved version 1.").waitFor();
  const start = await node("begin").boundingBox();
  await page.mouse.move(start.x + 50, start.y + 20);
  await page.mouse.down();
  await page.mouse.move(start.x + 120, start.y + 20, { steps: 10 });
  await page.mouse.up();
  await flow.getByText(/Unsaved changes/).waitFor();
  await button("Save flow").click();
  await flow.getByText("Saved version 2.").waitFor();
  await tab("Saved").click();
  await page.getByLabel("Version of Escalate missing owners").selectOption("1");
  await button("Load Escalate missing owners").click();
  await flow.getByText(/Loaded version 1/).waitFor();
  await tab("Saved").click();
  await page.getByLabel("Version of Escalate missing owners").selectOption("2");
  page.once("dialog", (d) => d.accept());
  await button("Load Escalate missing owners").click();
  await flow.getByText(/v2 · Saved/).waitFor();
  await page
    .getByLabel("Compare against")
    .selectOption({ label: "Escalate missing owners · v1" });
  await button("Rehearse 15 enquiries").click();
  await flow.getByText("15 checked · 2 paths").waitFor();
  await flow.getByText("5 would change · 0 blocked").waitFor();
  await flow.getByText("0 different").waitFor();
  await node("action").getByText("5", { exact: true }).waitFor();
  await shot("coverage");
  await button("Show visits to action").click();
  assert.equal(await flow.locator(".coverage-case").count(), 5);
  const resultsFile = page.waitForEvent("download");
  await button("Export rehearsal").click();
  const rows = await readFile(await (await resultsFile).path(), "utf8");
  assert.equal(rows.split("\r\n").length, 6);
  assert.match(rows, /ENQ-1052/);
  await button("Select rehearsal ENQ-1052").click();
  const original = await board();
  await button("Preview path").click();
  await button("Inspect step 3").click();
  await flow.locator(".flow-step.inspect").getByText("Dispatch").waitFor();
  await button("Next step").click();
  await flow.getByText("2 proposed local changes").waitFor();
  await shot("flow-trace");
  await button("Review changes").click();
  await page
    .getByRole("dialog")
    .getByText(/Dispatch/)
    .waitFor();
  const unchanged = await board();
  assert.deepEqual(
    [unchanged.tag, unchanged.phase, unchanged.version],
    [original.tag, original.phase, original.version],
  );
  await button("Apply changes").click();
  await flow.getByText(/applied 2 local changes/).waitFor();
  const changed = await board();
  assert.deepEqual(
    [changed.tag, changed.phase, changed.priority, changed.version],
    ["Dispatch", "escalated", "critical", original.version + 2],
  );
  await tab("Runs").click();
  await flow.locator(".saved-run").first().click();
  await flow.getByText(/Recorded execution/).waitFor();
  await flow.getByText("Applied · 2 local changes").waitFor();
  const downloading = page.waitForEvent("download");
  await button("Export flow").click();
  const file = await downloading;
  const data = await readFile(await file.path());
  assert.equal(JSON.parse(data).graph.nodes.length, 6);
  const upload = page.getByLabel("Workflow JSON");
  await upload.setInputFiles(
    fileURLToPath(new URL("../examples/n8n.json", import.meta.url)),
  );
  await flow.getByText("n8n graph").waitFor();
  await flow
    .locator(".react-flow__edge-path")
    .first()
    .waitFor({ state: "attached" });
  await shot("n8n-preview");
  await button("Close preview").click();
  await upload.setInputFiles({
    name: "langflow.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        data: {
          nodes: [
            {
              id: "raw-id",
              data: { type: "ChatInput", prompt: "never-render-this" },
            },
            { id: "other", data: { type: "ChatOutput" } },
          ],
          edges: [{ source: "raw-id", target: "other" }],
        },
      }),
    ),
  });
  await node("external-0").getByText("ChatInput").click();
  await flow.getByText(/0 inputs · 1 outputs/).waitFor();
  assert.doesNotMatch(await flow.innerText(), /raw-id|never-render-this/);
  await button("Close preview").click();
  await upload.setInputFiles({
    name: "relay.json",
    mimeType: "application/json",
    buffer: data,
  });
  await flow.getByText(/Unsaved changes/).waitFor();
  await button("Save flow").click();
  await flow.getByText("Saved version 1.").waitFor();
  await button("Full canvas").click();
  await button("Exit full canvas").waitFor();
  await page.keyboard.press("Escape");
  await button("Full canvas").waitFor();
  await button("Preview path").click();
  await button("Inspect step 2").waitFor();
  for (const width of [1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await button("Fit flow").click();
    await fits();
    if (width === 390) await shot("flows-390");
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  page.once("dialog", (d) => d.accept());
  await button("Reset demo").click();
  await page.getByRole("button", { name: /All enquiries 15/ }).click();
  await button("Preview change").waitFor();
}
