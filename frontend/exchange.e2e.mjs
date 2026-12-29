import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

/** Browser-only round trip in a disposable profile. Every copy is immutable. */
export async function exchange(page, root, source) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const input = page.getByLabel("Import cases");
  const first = structuredClone(source);
  Object.assign(first.cases[1], {
    max_ms: 9500,
    max_microusd: 0,
    tools: ["knowledge", "orders"],
    group: "fee-corrections",
  });
  await page.goto(root + "/?view=datasets&focus=" + source.id);
  async function loadAndSave(name, content) {
    await button("New dataset").click();
    await page
      .getByPlaceholder("Delivery policy checks")
      .fill("Round trip · " + name);
    await page.getByLabel("Dataset task").selectOption("invoice");
    await input.setInputFiles({
      name,
      mimeType: name.endsWith("csv") ? "text/csv" : "application/json",
      buffer: content,
    });
    await page.getByText("Case 1 of 3").waitFor();
    await page.locator(".eval-tabs button").nth(1).click();
    await page.getByText("Case 2 of 3").waitFor();
    assert.equal(await page.getByLabel("Maximum ms").inputValue(), "9500");
    assert.equal(
      await page.getByLabel("Maximum cost in micro USD").inputValue(),
      "0",
    );
    assert.equal(
      await page.getByLabel("Related case group").inputValue(),
      "fee-corrections",
    );
    const [saved] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/v1/datasets") &&
          r.request().method() === "POST",
      ),
      button("Save dataset").click(),
    ]);
    assert.equal(saved.status(), 200);
    const snapshot = await saved.json();
    assert.deepEqual(snapshot.cases, first.cases);
    await button("Test this dataset").waitFor();
  }
  await loadAndSave("first.json", Buffer.from(JSON.stringify(first)));
  for (const type of ["CSV", "JSON"]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      button(type).click(),
    ]);
    await loadAndSave(
      "cases." + type.toLowerCase(),
      await readFile(await download.path()),
    );
  }
  console.log(
    "Exchange · CSV and JSON preserved sources, checks, limits and groups across three copies",
  );
}
