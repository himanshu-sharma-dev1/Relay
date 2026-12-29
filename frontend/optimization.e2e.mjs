import assert from "node:assert/strict";
export async function review({ page, button, sizes }) {
  await page
    .getByRole("button", { name: /Open trace #/ })
    .last()
    .click();
  await button("Evaluate this trace").click();
  await button("Save rules snapshot").click();
  await page.getByText(/rules v1 · complete/).waitFor();
  await button("Inspect judge input").click();
  await button("Request one Gemini judgment").click();
  await page.getByText(/Grounding 5\/5/).waitFor();
  await sizes("judgment");
  await page
    .getByRole("combobox", { name: /Evaluation mode/ })
    .selectOption({ index: 1 });
  await button("Inspect judge input").click();
  await button("Request one Gemini judgment").click();
  await page.getByText("tie", { exact: true }).waitFor();
  await button("Create labeled case").click();
  await page
    .getByText(/Source trace #/)
    .first()
    .waitFor();
  await page.getByText("Tool, cost and timing checks").click();
  await page.getByLabel("Maximum ms").fill("500");
  await page.getByLabel("Expected JSON fields").fill('{"team":"Dispatch"}');
  await sizes("capture");
  await button("Save dataset").click();
  await button("Edit a copy").waitFor();
  await page
    .locator(".sidebar")
    .getByRole("button", { name: "Experiments", exact: true })
    .click();
  await page
    .locator("select")
    .filter({ hasText: "Fielddesk routing" })
    .first()
    .selectOption({ label: "Fielddesk routing · Custom assistant" });
  await button("Inspect matrix").click();
  await button("Run experiment").click();
  await page.getByText("Complete · 4 / 4").waitFor();
  await button("Improve instructions").click();
  for (const [label, set] of [
    ["Validation dataset", "Validation routing"],
    ["Final held-out dataset", "Reserved routing"],
  ]) {
    const select = page.getByLabel(label, { exact: true });
    const id = await select
      .locator("option")
      .filter({ hasText: set })
      .getAttribute("value");
    assert.ok(id);
    await select.selectOption(id);
  }
  await button("Inspect training failures").click();
  await page.getByRole("button", { name: /Draft with gemini-/ }).click();
  await button("Save proposal 1 as a version").click();
  await button("Inspect validation comparison").click();
  await sizes("proposals");
  await button("Run validation comparison").click();
  await page.getByText("Complete · 2 / 2").waitFor();
  await button("Return to proposals").click();
  await button("Improve instructions").click();
  await button("Inspect final comparison").click();
  await button("Run final comparison").click();
  await page.getByText("Complete · 2 / 2").waitFor();
  await button("Review limits").click();
  await button("Check release").click();
  await page.getByText("Passed limits").waitFor();
  page.once("dialog", (dialog) => dialog.accept());
  await button("Publish tested v3").click();
  await button("Review rollback").click();
  await button("Confirm rollback").click();
  await page.getByText(/Reverted ·/).waitFor();
  await sizes("rollback");
  console.log(
    "PASS trace capture, rules, blinded pair, optimizer, validation, final release and rollback",
  );
}
