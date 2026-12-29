/** Run via scripts/showcase.py --exercise in a disposable practice workspace. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const root = "http://127.0.0.1:1655";
const support = "http://localhost:1661/";
const builds = "http://localhost:1662/";
const invoices = "http://localhost:1663/";
const shots = process.env.RELAY_SCREENSHOTS;
if (shots) await mkdir(shots, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.RELAY_BROWSER || "chrome",
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 940 },
});
context.setDefaultTimeout(11500);
const errors = [];
const requests = [];
context.on("page", (page) => {
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    const url = new URL(r.url());
    if (
      r.status() >= 400 &&
      !(r.status() === 409 && url.pathname === "/api/v1/returns")
    )
      errors.push([url.pathname, r.status()]);
    if (r.request().method() === "POST") requests.push(url.pathname);
  });
});
const owner = await context.newPage();
const app = await context.newPage();
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const click = (page, name) => button(page, name).click();
const state = (page) => page.locator(".ex-case-head em");
const action = async (name) => {
  const saved = app.waitForResponse((r) => r.url().endsWith("/api/action"));
  await click(app, name);
  assert((await saved).ok(), "Client action failed · " + name);
  await app.locator("[aria-busy=false].ex-grid").waitFor();
};
async function open(page, name) {
  const [next] = await Promise.all([
    page.waitForEvent("popup"),
    link(page, name).click(),
  ]);
  await next.waitForLoadState("domcontentloaded");
  return next;
}
async function screenshot(page, name) {
  if (shots)
    await page.screenshot({
      animations: "disabled",
      path: shots + "/" + name + ".png",
    });
}
async function sizes(page, name) {
  for (const width of [768, 390, 320, 1024, 1440]) {
    await page.setViewportSize({ width, height: 940 });
    await page.evaluate(() => document.fonts.ready);
    const excess = await page.evaluate(() =>
      [
        document.body,
        ...document.querySelectorAll(
          ".workspace-page,.wb-main,.wb-card,.return-detail,.trial-outputs,.ex-grid,.ex-detail,.ex-card,.ex-row,.ex-hero,.ex-header,.ex-process,.wf-grid,.build-body",
        ),
      ]
        .filter((x) => x.clientWidth && x.scrollWidth > x.clientWidth + 2)
        .map((x) => [x.className, x.scrollWidth - x.clientWidth]),
    );
    assert.deepEqual(
      excess,
      [],
      name + " horizontal overflow at " + width + " " + JSON.stringify(excess),
    );
    if (width >= 768) {
      const aligned = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            ".wf-grid,.build-body,.record-split,.client-trial",
          ),
        )
          .filter((n) => n.children.length === 2 && n.clientWidth)
          .every((n) => {
            const [a, b] = Array.from(n.children).map((x) =>
              x.getBoundingClientRect(),
            );
            return b.left >= a.right - 2;
          }),
      );
      assert(aligned, name + " inspector below source at " + width);
    }
    if (width !== 320) await screenshot(page, name + "-" + width);
  }
}
async function decide(page, approve = true) {
  await click(page, "Inspect current source");
  await page
    .getByLabel(/Review note/)
    .fill("Checked the original practice source");
  await click(page, approve ? "Approve return" : "Reject draft");
  await page
    .locator(".return-state")
    .getByText(approve ? "Ready to collect" : "Rejected", { exact: true })
    .waitFor();
}
async function receive(page) {
  await action("Refresh from Relay");
  assert.equal(await state(app).textContent(), "Ready to collect");
  await action("Collect approved draft");
  assert.equal(await state(app).textContent(), "Verified");
  await click(page, "Refresh returns");
  await page
    .locator(".return-state")
    .getByText("Verified", { exact: true })
    .waitFor();
  await page
    .getByText(/Exact source, version, decision and output matched/)
    .first()
    .waitFor();
  await action("Recheck destination");
  assert.equal(await state(app).textContent(), "Verified");
}
async function trial(fixed) {
  const compare = await open(app, "Compare a prompt fix");
  await click(compare, "Use example fix");
  await click(compare, "Inspect comparison");
  await compare.getByText("Inspected model input").waitFor();
  await sizes(compare, "trial-input");
  await click(compare, "Run candidate");
  await compare.locator(".trial-diff").waitFor();
  const evidence = compare.locator(".trial-diff");
  assert.match(
    await evidence.innerText(),
    fixed ? /The fix matched the test/ : /Both versions matched/,
  );
  assert.match(await evidence.innerText(), /Reused trace #/);
  if (fixed)
    assert.match(await evidence.innerText(), /No refund commitment · fixed/);
  else
    assert.equal(
      await evidence.getByText("USD 50.00 over the expected total").count(),
      2,
    );
  await sizes(compare, "trial-" + (fixed ? "fixed" : "held"));
  await compare.close();
  assert.equal(await state(app).textContent(), "Held by checks");
}
try {
  await owner
    .goto(root + "/accounts/login/#pair=" + process.env.RELAY_TEST_PAIR)
    .catch(() => {
      throw Error("Unable to sign in");
    });
  await owner.locator(".practice-bar").waitFor();
  await owner.locator(".aw-examples a").first().waitFor();
  assert.equal(await owner.locator(".aw-examples a").count(), 3);
  assert.equal(
    (await context.request.get(support + "relay/records/FD-104")).status(),
    403,
  );
  assert.equal(
    (
      await context.request.post(invoices + "api/action", {
        data: { op: "create", text: "Should never be stored" },
      })
    ).status(),
    403,
  );
  const initial = await (
    await context.request.get(root + "/api/v1/returns")
  ).json();
  assert.equal(initial.items.length, 10);
  assert.equal(initial.items.filter((r) => r.state === "verified").length, 3);
  assert.equal(initial.items.filter((r) => r.state === "held").length, 5);
  await sizes(owner, "workspace");
  console.log(
    "Practice · checked application links, keys and ten existing returns",
  );

  await app.goto(invoices + "?case=IV-275");
  await app.getByText(/USD 50.00 over/).waitFor();
  assert.equal(await button(app, "Collect approved draft").count(), 0);
  await sizes(app, "invoice-issue");
  await trial(false);
  await click(app, "Revise");
  const text = app.getByLabel("Printed invoice");
  await text.fill(
    (await text.inputValue()).replace("Total 275.00", "Total 225.00"),
  );
  await action("Save revision");
  await action("Extract fields");
  await app.getByText("Printed total matches").waitFor();
  const invoice = await open(app, "Review in Relay");
  await invoice
    .locator(".return-detail")
    .getByText("Printed total matches")
    .waitFor();
  await sizes(invoice, "review");
  await decide(invoice);
  await receive(invoice);
  await sizes(app, "invoice-repaired");
  await invoice.close();
  await app.reload();
  await app.getByText("v1 · Held by checks · archived").waitFor();
  const stored = await (
    await context.request.get(invoices + "api/state")
  ).json();
  const item = stored.items.find((x) => x.id === "IV-275");
  assert.equal(item.receipt.version, 2);
  assert.equal(item.past[0].receipt, null);
  assert.equal(
    item.events.filter((e) => e.event.startsWith("Approved record")).length,
    1,
  );
  console.log(
    "Invoice · mismatch, held comparison, revision, approval, exact receipt, safe recheck",
  );

  await app.goto(support + "?case=FD-356");
  await app.getByText("No refund commitment", { exact: true }).waitFor();
  await trial(true);
  await app.goto(support + "?case=FD-205");
  const stale = await open(app, "Review in Relay");
  await click(stale, "Inspect current source");
  await button(stale, "Approve return").waitFor();
  await click(app, "Revise");
  await app
    .getByLabel("Customer request")
    .fill(
      "A duplicate charge was made. Which invoice reference should I send?",
    );
  await action("Save revision");
  const conflict = stale.waitForResponse((r) => r.status() === 409);
  await click(stale, "Approve return");
  await conflict;
  await stale.locator(".return-state").getByText("Source changed").waitFor();
  await stale.close();
  await action("Draft reply");
  await action("Collect approved draft");
  await app
    .getByRole("alert")
    .getByText(/Nothing collected/)
    .waitFor();
  const pending = await open(app, "Review in Relay");
  await decide(pending, false);
  await pending.close();
  await action("Refresh from Relay");
  assert.equal(await state(app).textContent(), "Rejected");
  await app.goto(support + "?case=FD-418");
  await action("Draft reply");
  const ticket = await open(app, "Review in Relay");
  await decide(ticket);
  await receive(ticket);
  await sizes(app, "support");
  await ticket.close();
  const trace = await open(
    app,
    (
      await app
        .locator(".ex-links a")
        .filter({ hasText: /^Trace #/ })
        .innerText()
    ).trim(),
  );
  await trace.getByRole("navigation", { name: "Related records" }).waitFor();
  await trace
    .getByRole("button", { name: /App return #/ })
    .first()
    .click();
  await trace.locator(".return-state").getByText("Verified").waitFor();
  await trace.close();
  console.log(
    "Support · fixed regression, stale version, rejected and approved replies, trace to decision",
  );

  await app.goto(builds + "?case=demo-86081-1");
  await app.getByLabel("Compare another attempt").selectOption("demo-86081-2");
  await app.getByText("Same commit · separate observation").waitFor();
  await sizes(app, "attempts");
  await app.goto(builds + "?case=demo-86082-1");
  await app.getByText("Job evidence available", { exact: true }).waitFor();
  assert.equal(await button(app, "Collect approved draft").count(), 0);
  await app.goto(builds + "?case=demo-86083-1");
  await action("Analyze build");
  const diagnosis = await open(app, "Review in Relay");
  await decide(diagnosis);
  await receive(diagnosis);
  await diagnosis.close();
  await owner.goto(root + "/?view=builds");
  await button(owner, "Export for DevOps Copilot").waitFor();
  await sizes(owner, "build-monitor");
  const [download] = await Promise.all([
    owner.waitForEvent("download"),
    click(owner, "Export for DevOps Copilot"),
  ]);
  await app.locator("input[type=file]").setInputFiles(await download.path());
  await app
    .locator(".ex-case-head code")
    .getByText(/local-/)
    .waitFor();
  await action("Analyze build");
  console.log(
    "DevOps · compared attempts, held unavailable evidence, approved a report and imported a monitor export",
  );

  await owner.goto(root + "/?view=flows&focus=work");
  await owner.getByLabel("Edit step").waitFor();
  await sizes(owner, "workflow-canvas");
  await owner.goto(root + "/?view=flows&focus=work-2");
  await owner.getByText(/Step evidence/).waitFor();
  await sizes(owner, "workflow-inspector");
  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.locator(".wf-grid .wb-list button").first().click();
  assert((await owner.locator(".wf-grid aside").boundingBox()).y < 660);
  await click(owner, "Back to steps");
  await owner.goto(root + "/?view=approvals&focus=return-3");
  await owner.locator(".return-detail").waitFor();
  await owner.waitForFunction(
    () =>
      document.querySelector(".split-detail").getBoundingClientRect().y < 310,
  );
  assert.equal(requests.filter((s) => s === "/api/v1/return-trials").length, 4);
  assert.deepEqual(errors, []);
  console.log("Responsive review, workflow and mobile selection checks passed");
} catch (e) {
  await Promise.all(
    context.pages().map((p, n) => screenshot(p, "failure-" + n)),
  );
  throw e;
} finally {
  await browser.close();
}
