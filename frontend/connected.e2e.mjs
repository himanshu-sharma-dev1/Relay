/** Run via scripts/showcase.py --exercise in a disposable practice workspace. */
import { chromium } from "playwright";
import { checkApplication } from "./checks.e2e.mjs";
import { exchange } from "./exchange.e2e.mjs";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";

const root = "http://127.0.0.1:11655";
const support = "http://localhost:11661/";
const builds = "http://localhost:11662/";
const invoices = "http://localhost:11663/";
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
  await click(owner, "Guided demos");
  const guide = owner.getByRole("dialog");
  for (const [name, port, id] of [
    ["Invoices", 11663, "IV-275"],
    ["Support", 11661, "FD-356"],
    ["DevOps", 11662, "demo-86081-1"],
  ]) {
    await click(guide, name);
    assert.equal(
      await link(guide, "Open " + id).getAttribute("href"),
      "http://localhost:" + port + "/?case=" + id,
    );
    assert.equal(await guide.getByRole("listitem").count(), 4);
  }
  for (const [label, focus] of [
    ["FlightDesk", "connect"],
    ["Shopify", "source-shopify"],
    ["Hugging Face", "source-huggingface"],
  ]) {
    await click(guide, label);
    assert.equal(
      await link(guide, "Open " + label).getAttribute("href"),
      "/?view=developer&focus=" + focus,
    );
    assert.equal(
      await link(guide, "Download " + label + " video").getAttribute("href"),
      "https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-" +
        label.replace(" ", "-") +
        ".mp4",
    );
    assert.equal(await guide.getByRole("listitem").count(), 4);
  }
  await click(guide, "Invoices");
  const lab = await Promise.all([
    context.waitForEvent("page"),
    link(guide, "Try 20 invoice cases").click(),
  ]).then(([page]) => page);
  await lab.getByText(/Recorded judge 5\/5/).waitFor();
  assert.equal(await lab.locator("#state").innerText(), "Hold");
  await lab.locator("#follow").click();
  await lab.getByText("The model fixes the sum", { exact: true }).waitFor();
  assert.equal(
    await lab
      .locator("#rules .failed")
      .innerText()
      .then((t) => t.includes("Printed amounts")),
    true,
  );
  await lab.locator("#follow").click();
  await lab.getByText("Ready for review", { exact: true }).waitFor();
  await lab.close();
  console.log(
    "Invoice challenge · source, answer and correction lead to separate decisions",
  );
  await click(guide, "Connect");
  assert.equal(
    await link(guide, "Open Developer hub").getAttribute("href"),
    "/?view=developer",
  );
  await guide.getByText(/Temporary data/).waitFor();
  const beforeReplay = requests.length;
  await click(guide, "Recheck Gemini runs");
  for (const [lesson, count, proof] of [
    ["Connect", 3, "identical replies"],
    ["Support", 1, "invoice reference"],
    ["DevOps", 3, "step 3"],
    ["Invoices", 2, "Subtotal + tax = total"],
  ]) {
    await click(guide, lesson);
    const review = guide.getByRole("region", { name: "Recorded Gemini runs" });
    await review.waitFor();
    assert.equal(await review.getByRole("button").count(), count);
    assert((await review.innerText()).includes(proof));
    if (lesson === "Invoices") {
      await review.getByText("$50.00", { exact: true }).waitFor();
      await review.locator("summary").click();
      await review.getByText(/"total": 27500/).waitFor();
      assert.match(await review.innerText(), /Judge 5\/5 · Rules fail/);
      await review.getByRole("button").first().click();
      await review.getByText(/HTTP 503/).waitFor();
    }
  }
  await click(guide, "Back to steps");
  assert.equal(requests.length, beforeReplay);

  const practiceCookies = (await context.cookies(root)).map((c) => c.name);
  assert(practiceCookies.includes("relay_rehearsal"));
  assert(practiceCookies.includes("relay_rehearsal_csrf"));
  assert(!practiceCookies.includes("relay_examples"));
  await owner.keyboard.press("Escape");
  await guide.waitFor({ state: "hidden" });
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

  const before = requests.length;
  const costs = await context.newPage();
  await costs.goto(root + "/?view=traces&focus=cost");
  const costPane = costs.getByRole("region", { name: "Verified outcome cost" });
  const destination = costPane.getByLabel("Return destination");
  await destination.selectOption({ label: "Fielddesk Support · test" });
  await costPane.getByText(/across 3 attempts · 1 verified/).waitFor();
  const ledger = await (
    await context.request.get(root + "/api/v1/traces")
  ).json();
  const relevant = ledger.runs.filter(
    (r) => ledger.links[r.id]?.destination?.name === "Fielddesk Support",
  );
  assert.equal(relevant.length, 3);
  const expected = relevant
    .flatMap((r) => r.trace)
    .filter((s) => ["Generate", "Judge"].includes(s.label))
    .reduce((v, s) => v + s.usd, 0);
  assert(expected > 0);
  assert.equal(
    await costPane.locator(".ob-equation strong").textContent(),
    "$" + expected.toFixed(7),
  );
  await costPane.getByLabel("Attempts", { exact: true }).fill("3000");
  await costPane.getByLabel("Budget (USD)").fill("0");
  await costPane.getByText(/over budget/).waitFor();
  assert.equal(
    await costPane.locator("output strong").textContent(),
    "$" + (expected * 1000).toFixed(7) + " projected",
  );
  await costPane.getByRole("button", { name: /Verified\s*1/ }).click();
  assert.equal(await costPane.locator(".ob-attempts > div").count(), 1);
  await sizes(costs, "verified-costs");
  await costPane.getByRole("button", { name: /Return #/ }).click();
  await costs
    .locator(".return-state")
    .getByText("Verified", { exact: true })
    .waitFor();
  await costs.route("**/api/v1/traces", async (route) => {
    const altered = structuredClone(ledger);
    altered.runs
      .find((r) => r.id === relevant[0].id)
      .trace.find((s) => s.label === "Generate").usd = null;
    await route.fulfill({ json: altered });
  });
  await costs.goto(root + "/?view=traces&focus=cost");
  await destination.selectOption({ label: "Fielddesk Support · test" });
  await costPane.getByText(/1 unpriced across/).waitFor();
  assert.equal(
    await costPane.locator(".ob-equation strong").textContent(),
    "—",
  );
  await costPane.getByText("Missing prices").waitFor();
  await costs.close();
  assert.equal(requests.length, before);
  console.log(
    "Costs · real receipts, cost per verified return, budget estimate and incomplete pricing",
  );
  await click(owner, "App outcomes");
  await owner.getByText("10 shown", { exact: true }).waitFor();
  await sizes(owner, "app-outcomes");
  await click(owner, "Judge disagreements 5");
  await owner.getByText("5 shown", { exact: true }).waitFor();
  await owner
    .locator(".req .wb-list button")
    .filter({ hasText: "IV-275" })
    .click();
  await owner
    .locator(".req-detail")
    .getByText("A high judge score missed a rule")
    .waitFor();
  const [summary] = await Promise.all([
    owner.waitForEvent("download"),
    click(owner, "Export summary"),
  ]);
  const report = JSON.parse(await readFile(await summary.path(), "utf8"));
  assert.equal(report.simulated, true);
  assert.equal(report.records.length, 5);
  assert.equal(report.metrics.disagreements, 5);
  assert.equal(report.metrics.calls, 10);
  assert.ok(!JSON.stringify(report).includes("IV-275"));
  await owner
    .getByLabel("Application filter")
    .selectOption({ label: "Document Intelligence · test" });
  await owner.getByText("4 shown", { exact: true }).waitFor();
  await owner.getByLabel("Request period").selectOption("7");
  await click(owner, "Held 3");
  await owner.getByText("3 shown", { exact: true }).waitFor();
  await owner
    .locator(".req .wb-list button")
    .filter({ hasText: "IV-275" })
    .click();
  await owner.reload();
  await owner.locator(".req-detail").getByText("IV-275 · v1").waitFor();
  assert.equal(await owner.getByLabel("Request period").inputValue(), "7");
  assert.equal(await owner.locator(".req .wb-list button").count(), 3);
  await sizes(owner, "app-investigation");
  const cohort = owner.url();
  await click(owner, "Compare a prompt fix");
  await owner.locator(".client-trial").waitFor();
  assert.equal(requests.length, before);
  console.log(
    "Outcomes · filtered failures, bounded costs, sanitized export and prompt handoff",
  );
  await owner.goto(cohort);
  await click(owner, "Create test set");
  await click(owner, "Clear selection");
  assert.ok(await button(owner, "Review 0 cases").isDisabled());
  await click(owner, "Select all");
  await sizes(owner, "choose-returns");
  await click(owner, "Review 3 cases");
  await owner.getByText("Case 1 of 3").waitFor();
  assert.equal(requests.length, before);
  const [savedCases] = await Promise.all([
    owner.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/datasets") && r.request().method() === "POST",
    ),
    click(owner, "Save dataset"),
  ]);
  const set = await savedCases.json();
  assert.ok(
    savedCases.ok(),
    "Dataset save HTTP " +
      savedCases.status() +
      " " +
      String(set.detail ?? "").slice(0, 100),
  );
  assert.equal(set.cases.length, 3);
  assert.ok(
    set.cases.every((c) => c.source_run && c.policy === "invoice" && !c.passed),
  );
  await click(owner, "Test this dataset");
  await click(owner, "Inspect matrix");
  const done = owner.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/experiments") &&
      r.request().method() === "POST" &&
      r.request().postDataJSON().step === 2,
  );
  await click(owner, "Run experiment");
  const assessment = await (await done).json();
  assert.equal(assessment.complete, true);
  assert.equal(assessment.matched, 3);
  assert.ok(assessment.cells.every((c) => c.tests["Client rules applied"]));
  await button(owner, "Report JSON").waitFor();
  await sizes(owner, "app-regression");
  console.log(
    "Dataset · three trace-linked invoice cases rerun with the original policy",
  );
  await exchange(owner, root, set);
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
  const sessionPage = await context.newPage();
  const earlier = requests.length;
  await sessionPage.goto(
    root + "/?view=developer&focus=invocation-" + item.result.invocation,
  );
  await click(sessionPage, "Follow session");
  const history = sessionPage.getByLabel("Session history");
  const proof = sessionPage.getByRole("region", {
    name: "session records details",
  });
  await history.getByText("Source v1", { exact: false }).waitFor();
  await proof.getByText("Verified", { exact: true }).first().waitFor();
  assert.equal(await history.locator("button").count(), 2);
  await sizes(sessionPage, "app-session");
  await history.locator("button").first().click();
  await proof.getByText("Held by checks", { exact: true }).first().waitFor();
  const [snapshot] = await Promise.all([
    sessionPage.waitForEvent("download"),
    click(sessionPage, "Export metrics"),
  ]);
  const exported = JSON.parse(await readFile(await snapshot.path(), "utf8"));
  assert.equal(exported.simulated, true);
  assert.equal(exported.metrics.verified, 1);
  assert.equal(exported.metrics.held, 1);
  assert.equal(exported.metrics.calls, 4);
  assert.deepEqual(
    exported.requests.map((r) => r.source_version),
    [1, 2],
  );
  assert.deepEqual(
    exported.traces.map((t) => t.request),
    [1, 2],
  );
  for (const identifier of [
    "IV-275",
    "Invoice extraction",
    "275.00",
    "Checked the original",
    "Invoice ledger",
  ])
    assert(!JSON.stringify(exported).includes(identifier));
  assert(!sessionPage.url().includes("IV-275"));
  await sessionPage.reload();
  await proof.getByText("Held by checks", { exact: true }).first().waitFor();
  await proof.getByRole("button", { name: /View spans #/ }).click();
  await click(sessionPage, "Follow session");
  await proof.getByText("Held by checks", { exact: true }).first().waitFor();
  await history.locator("button").last().click();
  await proof.getByRole("button", { name: /Return #/ }).click();
  await sessionPage
    .locator(".return-state")
    .getByText("Verified", { exact: true })
    .waitFor();
  assert.equal(earlier, requests.length);
  await sessionPage.close();
  console.log(
    "Session · held v1 and verified v2, request and span links, anonymized export, zero writes",
  );

  await app.goto(support + "?case=FD-104");
  const beforeRoute = await (
    await context.request.get(support + "api/state")
  ).json();
  const originalTicket = beforeRoute.items.find((i) => i.id === "FD-104");
  const runCount = async () =>
    (await (await context.request.get(root + "/api/v1/traces")).json()).total;
  const previousRuns = await runCount();
  await action("Run routing graph");
  const graphPanel = app.getByRole("region", { name: "LangGraph routing" });
  await graphPanel.getByText("In transit", { exact: true }).waitFor();
  await graphPanel.getByText("Suggested team · Dispatch").waitFor();
  await graphPanel.getByText(/spans · 0 model calls/).waitFor();
  await sizes(app, "routing");
  const graph = await open(app, "Inspect graph trace");
  await graph
    .getByRole("heading", { name: "LangGraph · support routing" })
    .waitFor();
  const graphData = await (
    await context.request.get(root + "/api/v1/live-traces?session=FD-104")
  ).json();
  const event = graphData.items.find(
    (t) => t.name === "LangGraph · support routing",
  );
  assert.equal(event.invocation, originalTicket.result.invocation);
  assert.equal(event.spans.filter((s) => s.kind === "tool").length, 2);
  assert.equal(event.spans.filter((s) => s.kind === "model").length, 0);
  assert(!JSON.stringify(event).includes("PKG-104"));
  const spans = graph.getByRole("region", { name: "Span inspector" });
  await click(graph, "Tools 2");
  assert.equal(await spans.locator(".dev-span").count(), 2);
  await spans.locator(".dev-span").filter({ hasText: "parcel_status" }).click();
  await spans.getByRole("button", { name: /Parent · parcel/ }).click();
  const selectedSpan = spans.getByRole("region", { name: "Selected span" });
  await selectedSpan.getByText("Self time", { exact: true }).waitFor();
  await selectedSpan.getByLabel("Child spans").selectOption({ index: 1 });
  await selectedSpan.getByText("parcel_status", { exact: true }).waitFor();
  await graph.getByLabel("Waterfall zoom").selectOption("4");
  await graph.getByLabel("Move waterfall window").press("Home");
  await click(graph, "Most self time");
  const topSpan = await spans.locator(".dev-span[aria-pressed=true]").count();
  assert.equal(topSpan, 1);
  await sizes(graph, "routing-trace");
  await click(graph, "Follow session");
  await graph.getByText("2 tool spans · 0 retry spans").waitFor();
  assert.equal(await graph.locator(".ob-session-trace").count(), 2);
  await graph.close();
  const updatedTicket = (
    await (await context.request.get(support + "api/state")).json()
  ).items.find((i) => i.id === "FD-104");
  assert.deepEqual(updatedTicket.receipt, originalTicket.receipt);
  assert.deepEqual(updatedTicket.result, originalTicket.result);
  await app.goto(support + "?case=FD-356");
  await action("Run routing graph");
  await graphPanel.getByText("Suggested team · Billing").waitFor();
  await graphPanel.getByText(/Draft checks still apply/).waitFor();
  assert.equal(await state(app).textContent(), "Held by checks");
  assert.equal(await runCount(), previousRuns);
  console.log(
    "LangGraph · real parcel and policy tool timings, linked app trace, no model or approval changes",
  );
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

  await owner.goto(root + "/?view=developer");
  await owner
    .getByLabel("Application and environment")
    .selectOption({ label: "Fielddesk Support · test" });
  await click(owner, "Get starter kit");
  await sizes(owner, "starter-kit");
  for (const [runtime, key] of [
    ["Python", "python"],
    ["Node.js", "node"],
  ]) {
    await owner.getByLabel("Starter language").selectOption(key);
    const [download] = await Promise.all([
      owner.waitForEvent("download"),
      click(owner, "Download " + runtime + " kit"),
    ]);
    assert.ok(download.suggestedFilename().startsWith("relay-" + key + "-"));
    const archive = await readFile(await download.path());
    assert.equal(archive.subarray(0, 2).toString(), "PK");
  }
  await click(owner, "App outcomes");
  await owner.getByText("App outcomes", { exact: true }).waitFor();
  assert.equal(
    await owner
      .getByLabel("Application filter")
      .locator("option:checked")
      .textContent(),
    "Fielddesk Support · test",
  );
  console.log("Kits · both browser downloads and filtered application links");
  await owner.goto(root + "/?view=connections");
  await click(owner, "Check connections");
  await owner
    .locator(".conn-checks [data-service=gemini]")
    .getByText("Example", { exact: true })
    .waitFor();
  await owner
    .locator(".conn-checks [data-service=github]")
    .getByText("Example", { exact: true })
    .waitFor();
  await owner
    .locator(".conn-checks [data-service=mcp]")
    .getByText(/Reachable|Review needed/)
    .waitFor();
  await button(owner, "Check connections").waitFor();
  await sizes(owner, "checks");
  await click(owner, "Recheck Gemini model");
  await button(owner, "Check connections").waitFor();
  await click(owner, "Hide results");
  assert.equal(await owner.locator(".conn-checks").count(), 0);
  console.log(
    "Diagnostics · example isolation, MCP tool discovery, local workflow status",
  );
  await owner.goto(root + "/?view=flows&focus=work");
  await owner.getByLabel("Edit step").waitFor();
  await sizes(owner, "workflow-canvas");
  const downloadWorkflow = async (name, file, expected) => {
    const [download] = await Promise.all([
      owner.waitForEvent("download"),
      click(owner, name),
    ]);
    const raw = await readFile(await download.path(), "utf8");
    const recipe = JSON.parse(raw);
    assert.equal(recipe.active, false);
    const calls = recipe.nodes.filter(
      (n) => n.type === "n8n-nodes-base.httpRequest",
    );
    assert.deepEqual(
      calls.map((n) => n.parameters.url),
      expected.map((path) => root + "/api/v1/" + path),
    );
    assert(
      calls.every(
        (n) =>
          n.parameters.genericAuthType === "httpHeaderAuth" && !n.credentials,
      ),
    );
    for (const n of calls) {
      const expression = n.parameters.jsonBody;
      if (expression?.startsWith("={{"))
        assert.equal(expression.indexOf("}}"), expression.length - 2);
    }
    assert(!raw.includes("Bearer ") && !raw.includes("127.0.0.1:1654"));
    if (process.env.RELAY_TEST_DOWNLOADS)
      await download.saveAs(
        process.env.RELAY_TEST_DOWNLOADS + "/" + file + ".json",
      );
  };
  await owner
    .getByLabel("Workflow template", { exact: true })
    .selectOption({ label: "Webhook inbox" });
  await click(owner, "Save workflow");
  await button(owner, "Inspect workflow").waitFor();
  await click(owner, "Triggers");
  await downloadWorkflow("Download n8n intake", "intake", ["workflows/intake"]);
  assert.equal(await owner.getByLabel("New webhook token").count(), 0);
  await sizes(owner, "queue-n8n");
  await owner.goto(root + "/?view=developer&focus=guide-n8n");
  await downloadWorkflow("Download n8n workflow", "agent", [
    "sdk/invoke",
    "sdk/receipt",
  ]);
  await click(owner, "HTTP");
  for (const snippet of await owner
    .locator(".dev-snippet pre")
    .allTextContents())
    assert(snippet.includes(root));
  await click(owner, "Gemini");
  assert.equal(await owner.locator(".dev-snippet").count(), 0);
  console.log(
    "n8n · both credential-free imports use the active host and avoid implicit trigger creation",
  );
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
  await checkApplication(owner, sizes, downloadWorkflow);
  // Each source check deliberately submits a draft with duplicate JSON fields.
  assert.deepEqual(errors, [
    ["/api/v1/developer/sources", 400],
    ["/api/v1/developer/sources", 400],
  ]);
  console.log("Responsive review, workflow and mobile selection checks passed");
} catch (e) {
  await Promise.all(
    context.pages().map((p, n) => screenshot(p, "failure-" + n)),
  );
  throw e;
} finally {
  await browser.close();
}
