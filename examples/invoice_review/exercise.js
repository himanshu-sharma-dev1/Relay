"use strict";
const byId = (id) => document.getElementById(id);
const show = (id, visible) => {
  byId(id).hidden = !visible;
};
const text = (id, value) => {
  byId(id).textContent = value;
};
const create = (tag, content) => {
  const el = document.createElement(tag);
  el.textContent = content;
  return el;
};
const { version, cases, metrics, orders } = JSON.parse(
  byId("data").textContent,
);
const findCase = (id) => cases.find((c) => c.id === id);
const money = (v) => (v / 100).toFixed(2);
let current = 0,
  order = "",
  choices = [],
  start = 0;
const time = (ms) => (ms / 1000).toFixed(1) + " s";
function page(section) {
  for (const id of ["work", "intro", "results"]) show(id, id === section);
  show("tools", section !== "work" || !order);
  window.scrollTo(0, 0);
}
function display(c, assisted) {
  const trial = !!order;
  page("work");
  show("picker", !trial);
  show("stop", trial);
  show("lesson", !trial);
  show("method", !trial);
  show("choices", trial);
  text(
    "counter",
    trial
      ? "Order " + order + "  /  " + (choices.length + 1) + " of 8"
      : "Case " +
          (current + 1) +
          " of " +
          cases.length +
          "  /  Synthetic document",
  );
  text("title", trial ? (assisted ? "With Relay" : "On your own") : c.title);
  text("raw", c.source);
  text("lines", c.source.includes("\r\n") ? "CRLF endings" : "Plain text");
  const fields = byId("fields");
  fields.replaceChildren();
  for (const [name, value] of Object.entries(c.output)) {
    const amount =
      ["subtotal", "tax", "total"].includes(name) && Number.isInteger(value);
    fields.append(
      create("dt", name),
      create("dd", amount ? money(value) : String(value)),
    );
  }
  text(
    "origin",
    c.captured
      ? "Gemini · Recorded judge " + c.captured.score + "/5"
      : "Constructed output · No judge",
  );
  const review = c.decision === "review";
  text(
    "state",
    assisted ? (review ? "Ready for review" : "Hold") : "Your call",
  );
  byId("state").classList.toggle("failed", assisted && !review);
  const rules = byId("rules");
  rules.replaceChildren();
  if (!assisted) {
    rules.append(
      create(
        "p",
        "Check the reference, currency, printed amounts and arithmetic. A missing, extra or ambiguous value should stop the handoff.",
      ),
    );
  } else {
    for (const [name, ok] of Object.entries(c.checks)) {
      const line = create("div", "");
      const icon = create("b", ok ? "✓" : "×");
      icon.setAttribute("aria-label", ok ? "Passed" : "Failed");
      line.append(icon, create("span", name));
      line.classList.toggle("failed", !ok);
      rules.append(line);
    }
  }
  if (!trial) {
    byId("jump").selectedIndex = current;
    byId("prev").disabled = current === 0;
    byId("next").disabled = current === cases.length - 1;
    const match = c.expect === c.decision;
    text(
      "match",
      match ? "Why this decision" : "Regression · Expected " + c.expect,
    );
    byId("match").classList.toggle("failed", !match);
    text(
      "why",
      match
        ? c.why
        : "Compare the result above with the original label. " + c.why,
    );
    text(
      "follow",
      [
        "Change only the answer →",
        "Correct the source →",
        "Try a mixed currency →",
      ][current] ||
        (current === cases.length - 1 ? "First case ↗" : "Next case →"),
    );
  } else {
    // Prevent an earlier result being visible to assistive technology during the trial.
    text("why", "");
    text("match", "");
    byId("title").focus({ preventScroll: true });
    start = performance.now();
  }
}
function browse(i) {
  order = "";
  current = i;
  display(cases[i], true);
}
function trialIntro() {
  order = "";
  page("intro");
}
function advance() {
  if (choices.length === orders[order].length) {
    finish();
    return;
  }
  const step = orders[order][choices.length];
  display(findCase(step.id), step.assisted);
}
function choose(decision) {
  const step = orders[order]?.[choices.length];
  if (!step) return;
  choices.push({
    id: step.id,
    decision,
    elapsed_ms: Math.round(performance.now() - start),
  });
  advance();
}
function finish() {
  page("results");
  show("tools", true);
  const scores = byId("scores"),
    answers = byId("answers");
  scores.replaceChildren();
  answers.replaceChildren();
  const checked = choices.map((c, i) => ({
    ...c,
    ...orders[order][i],
    correct: c.decision === findCase(c.id).expect,
  }));
  for (const helped of [false, true]) {
    const items = checked.filter((c) => c.assisted === helped);
    const times = items.map((c) => c.elapsed_ms).sort((a, b) => a - b);
    const card = create("section", "");
    card.append(
      create("small", helped ? "With Relay" : "Manual"),
      create(
        "b",
        items.filter((c) => c.correct).length +
          " / " +
          items.length +
          " correct",
      ),
      create(
        "span",
        "Median decision time · " + time((times[1] + times[2]) / 2),
      ),
    );
    scores.append(card);
  }
  for (const c of checked) {
    const row = create("div", "");
    row.append(
      create(
        "span",
        findCase(c.id).title + " · " + (c.assisted ? "Assisted" : "Manual"),
      ),
      create(
        "span",
        "You chose " +
          c.decision +
          " · Expected " +
          findCase(c.id).expect +
          " · " +
          time(c.elapsed_ms),
      ),
    );
    row.classList.toggle("failed", !c.correct);
    answers.append(row);
  }
  byId("resultTitle").focus({ preventScroll: true });
}
function save() {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ version, order, choices }, null, 2)], {
      type: "application/json",
    }),
  );
  const a = create("a", "");
  a.href = url;
  a.download = "relay-review-" + order + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
cases.forEach((c, i) =>
  byId("jump").add(new Option(i + 1 + ". " + c.title, String(i))),
);
byId("jump").onchange = (e) => browse(Number(e.target.value));
byId("prev").onclick = () => browse(current - 1);
byId("next").onclick = () => browse(current + 1);
byId("follow").onclick = () => browse((current + 1) % cases.length);
byId("browse").onclick = byId("again").onclick = () => browse(0);
byId("test").onclick = byId("stop").onclick = trialIntro;
byId("download").onclick = save;
byId("review").onclick = () => choose("review");
byId("hold").onclick = () => choose("hold");
for (const key of ["A", "B"]) {
  byId("order" + key).onclick = () => {
    order = key;
    choices = [];
    advance();
  };
}
text(
  "metrics",
  metrics.matched +
    " of " +
    metrics.total +
    " regression labels matched. Wrongly sent to review · " +
    metrics.false_review +
    ". Wrongly held · " +
    metrics.false_hold +
    ". This small test set was selected to exercise known failures. It cannot estimate accuracy on unseen data.",
);
if (location.hash === "#trial") trialIntro();
else browse(0);
