import assert from "node:assert/strict";

export async function testControl({ page, button, shot, fits }) {
  await button("Pause playback").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await fits();
  await shot("room");
  const playbackVisible = () =>
    button("Change replay speed").evaluate(
      (node) => node.getBoundingClientRect().bottom <= innerHeight,
    );
  assert.ok(await playbackVisible());
  await button("Pause playback").click();
  const slider = page.getByLabel("Handoff history");
  const previous = await slider.inputValue();
  await button("Earlier handoff").click();
  assert.notEqual(await slider.inputValue(), previous);
  await button("Later handoff").click();
  assert.equal(await slider.inputValue(), previous);
  await button("Change replay speed").click();
  assert.equal(await button("Change replay speed").textContent(), "2×");
  await button("Inspect Relay node").focus();
  await page.keyboard.press("Enter");
  await page.getByText("Stage inspector").waitFor();
  await shot("trace-inspector");
  await button("Close inspector").click();
  await button("Zoom in").click();
  await button("Fit topology").click();
  await button("Wall view").click();
  await shot("wall");
  await button("Exit wall view").click();
  await button("Heatmap").click();
  await page.getByLabel("Group heatmap").selectOption("branch");
  await shot("heatmap");
  await button("Timing").click();
  await shot("timing");
  await page.getByLabel("Timing metric").selectOption("latency");
  await button("Topology").click();
  await button("Light theme").click();
  await shot("day-room");
  await button("Dark theme").click();
  await page.mouse.move(0, 0);
  for (const [width, height] of [
    [1280, 800],
    [1024, 768],
    [768, 970],
    [390, 844],
    [320, 760],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await shot("room-" + width);
    if (width >= 1280) assert.ok(await playbackVisible());
    await fits();
    await button("Heatmap").click();
    await fits();
    await button("Timing").click();
    await fits();
    await button("Topology").click();
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  await button("Inject traffic").click();
  await button("Run simulation").click();
  await page.getByText("12 synthetic handoffs added.").waitFor();
  await page.getByRole("button", { name: /All enquiries 27/ }).waitFor();
  await page
    .getByRole("button", { name: /Trace SIM-/ })
    .first()
    .waitFor();
  page.once("dialog", (dialog) => dialog.accept());
  await button("Reset demo").click();
  await page.getByRole("button", { name: /All enquiries 15/ }).waitFor();
  await button("Overview").click();
}
