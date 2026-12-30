# Relay · Codex Evidence Pack

**Himanshu Sharma** · Solo build · OpenAI × GeeksforGeeks · 27–30 December 2026

**[Current release](https://github.com/himanshu-sharma-dev1/Relay/releases/tag/v0.4.0)** · [Watch the narrated film](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Showcase.mp4) · [Rehearse the seven cases](../demos/README.md) · [Download the updated evidence brief](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Evidence.pdf)

**[Start with the current evidence](decisions.md)** · **[Trace model and effort decisions](effort.md)**

Compare the original 16/20 decisions with the updated 20/20 on the same cases. Trace a changed seat through a separate application. Review [two hosted proposals](../CATALOG_CHECKS.md) against current local checks, or [watch the 90-second cut](../demos/Relay-Preview.mp4). Use the eight-stage index to find the implementation, tests and rationale.

The original eight-page record below covers the initial release. The [showcase update](showcase.md) adds the guided rehearsal, Python and n8n runs, provider failures and review history.

## A perfect score. A $50 mistake.

An invoice says **$215 subtotal, $10 tax, $275 total**. An AI extractor copies every number correctly. The model judge gives it **5/5**. Should accounting accept it?

Relay holds the record. A reviewer can inspect the failed equation, request a corrected source and verify the exact revision the receiving application saved. Engineers can then turn the incident into a regression case.

![Invoice IV-275 with the printed total and failed check in Practice](blocked.png)

[Watch the 50-second walkthrough](relay.mp4) · [Download the PDF](Relay-Evidence.pdf) · [Run the release](https://github.com/himanshu-sharma-dev1/Relay/releases/tag/v0.2.0-hackathon) · [Inspect 89 commits](history.md)

The film uses scripted responses and working local applications. A separate hosted Gemini run reproduced the disagreement. Page 4 records its inputs and outputs.

**Reading guide** · 02 Run it / 03 Architecture / 04 Hosted experiment / 05–06 Lifecycle / 07 Codex decisions / 08 Failures and verification

---

# Try to get the wrong total through

Use the [tagged source ZIP](https://github.com/himanshu-sharma-dev1/Relay/archive/refs/tags/v0.2.0-hackathon.zip). From the extracted directory on macOS or Linux, use Python 3.12, uv, Node.js 22.17+ and npm. Allow network access for dependency downloads. No provider account is needed for Practice.

```sh
uv sync --frozen
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python scripts/showcase.py --open
```

Keep the paired browser open. On a fresh workspace open [invoice IV-275](http://localhost:1663/?case=IV-275) in that browser. The local links work after startup.

1. **Start with the contradiction.** Expand Judge 5. Find the failed arithmetic check. Version 1 has no receipt.
2. **Change only the source.** Click Revise. Replace `Total 275.00` with `Total 225.00` in the fictional invoice. Save revision, then Extract fields. Passing checks still leave a human decision.
3. **Review the handoff.** Choose Review in Relay, then Inspect current source. Compare the corrected total, add a review note and click Approve return.
4. **Test the distinction.** Refresh from Relay in the ledger. The draft is ready to collect. There is still no receipt. Choose Collect approved draft. Confirm Verified on version 2.
5. **Follow the money.** In [App outcomes](http://127.0.0.1:1655/?view=developer&focus=requests), find the invoice and choose Follow session. Compare both attempts. In [costs](http://127.0.0.1:1655/?view=traces&focus=cost), filter to Document Intelligence. Failed attempts also cost money.

## Prefer a repeatable browser check?

With Chrome installed run `.venv/bin/python scripts/showcase.py --exercise`. This uses disposable storage and alternate ports. The normal workspace retains edits, so use the exercise for a clean repeat. [Browser assertions](../../frontend/connected.e2e.mjs) · [Launcher](../../scripts/showcase.py)

---

# What counts as finished?

Relay grew out of an automation problem. A workflow can report success even when the wrong team receives a lead. AI adds a second ambiguity. An answer can score well yet fail a business rule. Relay keeps these decisions separate.

| Boundary | What it proves | What can still go wrong |
| --- | --- | --- |
| Client → SDK | A specific request reached Relay | A retry may be mistaken for new work |
| Agent → checks | Output and source can be compared | A faithful extraction may copy a source error |
| Reviewer → app | An exact draft was approved | The app may never collect it |
| App → verification | Saved data can be read and matched | A missing or stale read cannot prove success |

## Where to inspect the implementation

- **Build.** Django stores versioned instructions and [project contracts](../../apps/projects/contracts.py). Clients submit work via a [Python client](../../clients/python/relay_sdk/client.py) or [Node client](../../clients/node/index.mjs). The operator interface uses React.
- **Observe.** [Session history](../../apps/gateway/sessions.py) connects attempts to the calling app. A replay of a request and a revision of the source have different identities.
- **Evaluate.** Compare model judgment with deterministic checks. A mismatch becomes a reusable test case. [Evaluation guide](../EVALUATE.md)
- **Operate.** [Return handling](../../apps/gateway/returns.py) and the [Node ledger](../../examples/connected/invoices.mjs) separate approval, collection and verification. A client reading a response is insufficient evidence of delivery.

## Two more ways to challenge Relay

Open [Support](http://localhost:1661/?case=FD-356) and inspect the refund promise. Compare a prompt revision against policy. Open [DevOps](http://localhost:1662/?case=demo-86081-1) and compare the failed build with the successful rerun. Both are local examples. [Three app contracts](../PHASE_6_APPLICATIONS.md)

---

# Hosted experiment · 29 December

**Question.** Would a hosted model agree with the scripted example? A fresh temporary database, a published invoice agent with judging enabled and a Python SDK client sent the following fictional document to hosted `gemini-3.5-flash-lite`. The client then retrieved the result and repeated the identical request ID.

```text
Invoice DEMO-221
Currency USD
Subtotal 215.00
Tax 10.00
Total 275.00
```

| Recorded observation | Result |
| --- | --- |
| Total extracted in cents | 27,500 |
| Judge score | 5/5 |
| ID, currency, printed amounts, output contract | All four passed |
| Subtotal + tax = total | Failed · expected 22,500 cents |
| Overall result | Held · passed = false |
| Elapsed time reported by Relay | 7,113.14 ms |
| Generate · input / output tokens | 127 / 59 · estimated USD 0.0001856 |
| Judge · input / output tokens | 191 / 24 · estimated USD 0.0001173 |
| After retrieval and identical retry | 1 run · 1 read · 1 replay |

The three returned objects were equal. The model accurately preserved a bad total. A deterministic rule caught the error without asking another model to arbitrate. Cost is a Relay estimate. This single observation cannot establish accuracy, typical latency or billing.

**Scope.** This experiment ends at the SDK response. No financial system received a write. The separate Practice film demonstrates review and delivery with simulated inference. Future model answers may vary. [Repeat with your own hosted key](hosted.md) · [Provider adapter](../../apps/investigations/providers.py)

---

# Codex across the build · 1–4

## 01   Understand · What did the automation accomplish?

The original questions challenged why another observability or workflow product should exist. The product decision was to start from a dispatcher’s missing enquiry. A successful HTTP response can coexist with an absent or misrouted record. Codex helped turn the question into [15 replayable cases](../../examples/lead_cases.json). Each separates what the source expected from what a destination could prove. [Replay implementation](https://github.com/himanshu-sharma-dev1/Relay/commit/84073940f3de86e74a1683a1fa0ba2640064e5ab)

## 02   Plan · Define the boundaries before the screens

The first commit recorded the [architecture](../ARCHITECTURE.md) and [eight-week plan](../IMPLEMENTATION_PLAN.md). The schedule was a planning horizon. The dated history shows the actual elapsed time. One Django project keeps business rules and database transitions close. React presents source, attempts and destination side by side. Later feedback about empty tabs led to [six smaller phases](../NEXT_MVP.md) and fewer default destinations. [First plan](https://github.com/himanshu-sharma-dev1/Relay/commit/47488eb5b379b3718b7844e1358f3f71a5b9e7c6) · [Navigation revision](https://github.com/himanshu-sharma-dev1/Relay/commit/4dd12e5ab6d97d1c6ace624ed21530bb22ccd7ac)

## 03   Build · Make another program use Relay

Codex worked across [signed event intake](https://github.com/himanshu-sharma-dev1/Relay/commit/082ff6d2d30f26e66427fd2203903d2616860757), [independent CRM checks](https://github.com/himanshu-sharma-dev1/Relay/commit/945724fdf3dc731d4a6adc0637fe6b3d05424e36), [the React inbox](https://github.com/himanshu-sharma-dev1/Relay/commit/44fc42adc0d95eb3fa38e4ef4c347f3bf32f5bd6) and [SDK and agent integration](https://github.com/himanshu-sharma-dev1/Relay/commit/3c5887473a9bb1bca59cddf8b1d0594346ffec61). The decisive change was [three independent clients](https://github.com/himanshu-sharma-dev1/Relay/commit/0c10bff034814b0838dbe7b957b3b67cc30222f7). Each owns a record outside the dashboard. This lets a reviewer stop before collection and observe that an approval alone has changed nothing in the ledger.

## 04   Test · Compare what actually persisted

Codex exercised the browser and inspected the client’s stored state. In the film capture, assertions confirmed a version 2 receipt and a null version 1 receipt. The [connected browser suite](../../frontend/connected.e2e.mjs) also exercises stale evidence, approval and rechecks. For concurrent database behavior the project uses [PostgreSQL in CI](../../.github/workflows/relay.yml). A repeat request should reuse the saved result. A corrected source should produce a distinct attempt.

---

# Codex across the build · 5–8

## 05   Review · Try to disprove success

Review focused on what could invalidate a decision between reading and acting. Codex helped implement [matching evidence revisions](https://github.com/himanshu-sharma-dev1/Relay/commit/7ea0776229122fbc4386a6809dcf61513edf88f0), [serialized competing approvals](https://github.com/himanshu-sharma-dev1/Relay/commit/a02c673d576fd5938d3d0db9286e4b6d9a0d9c98) and [isolated demo sessions](https://github.com/himanshu-sharma-dev1/Relay/commit/deae7cde7dc2c71d6e754fff51e419d9c7285111). The rule for uncertain writes is to read again before considering recovery. [Lost-response work](https://github.com/himanshu-sharma-dev1/Relay/commit/648872a12290b828f12131650bc22add1742ce0b) exercises that risk against the sandbox. These are code and test artifacts, with no claim of external peer review.

## 06   Document · Give the next session constraints

The [repository instructions](../../AGENTS.md) capture constraints that persist across Codex sessions. Examples include retaining distinct enquiry IDs, showing uncertainty, keeping secrets server-side and requiring a real action behind a visible control. The [developer guide](../DEVELOPER.md) documents request identity and approval. The [release guide](../RELEASE.md) records what was exercised and where simulations remain. [Instruction change](https://github.com/himanshu-sharma-dev1/Relay/commit/2fc47f8a176b820134705b17a3158a6fff032d35)

## 07   Ship · Supply a usable starting point

A private workspace on port 1654 can use hosted inference. The isolated launcher on 1655 gives a reviewer repeatable inputs without credentials. Codex rebuilt the application from a clean Git archive and exercised the three clients in a disposable directory. [Application snapshot](https://github.com/himanshu-sharma-dev1/Relay/commit/d1c19c8ee3e9867bbef2cef7e30d5368c2af9de7) · [Versioned download](https://github.com/himanshu-sharma-dev1/Relay/archive/refs/tags/v0.2.0-hackathon.zip)

## 08   Automate · Keep a failure for next time

Codex helped wire [CI checks](https://github.com/himanshu-sharma-dev1/Relay/commit/ac0c3978ea24bedae62d3cf3653d568dfd4040f0), [Compose and measurements](https://github.com/himanshu-sharma-dev1/Relay/commit/c3224be64a30974cfb1f14f28a0b6112f4bc54c2) and [workflow evaluation](https://github.com/himanshu-sharma-dev1/Relay/commit/87c9eef3d465992fd3794bf8d64adcc96a061601). In the product, select an invoice session and save the attempts as a dataset. Run the same policy on those cases before changing a prompt. Compare deterministic failures with model scores. A future high score should still leave an incorrect total blocked. [GitHub Actions](https://github.com/himanshu-sharma-dev1/Relay/actions/workflows/relay.yml)

---

# How Codex was used

Times below are IST in December 2026. Selected user messages and session settings were matched to repository changes by topic and chronology. The local development record identifies **gpt-6.3-astra**. Medium and high are recorded effort settings. Persistent is reproduced as a session label without assigning it an effort level. There is no evidence here of switching among multiple coding models.

| Date / time | Setting | User direction and related artifact |
| --- | --- | --- |
| 27 · 21:13 | Medium | Challenge overlap with Langfuse and LangSmith. [Scope](../FEATURES.md) |
| 27 · 22:14 | Medium | “okay but dont we already have n8n zapier make and all such platforms doing this as well?” [Design](https://github.com/himanshu-sharma-dev1/Relay/commit/47488eb5b379b3718b7844e1358f3f71a5b9e7c6) |
| 27 · 22:56 | Medium | Start Relay and choose a maintainable stack. [Plan](../IMPLEMENTATION_PLAN.md) |
| 28 · 00:04 | High | “okay so have we completed all 8 weeks or is this still a demo?” [Verification record](../RELEASE.md) |
| 28 · 00:22 | Persistent | “dont run any local model on this machine” [Provider selection](../../apps/investigations/providers.py) |
| 28 · 08:45 | Persistent | “Right now all things are like hardcoded or demo related.” [Connected apps](https://github.com/himanshu-sharma-dev1/Relay/commit/0c10bff034814b0838dbe7b957b3b67cc30222f7) |
| 28 · 19:45 | Medium | Split the work into six phases. [Roadmap](../NEXT_MVP.md) |
| 29 · 12:03 | Persistent | Fix detail panes opening below selections. [Responsive inspectors](https://github.com/himanshu-sharma-dev1/Relay/commit/87c9eef3d465992fd3794bf8d64adcc96a061601) |
| 29 · 21:39 | Medium | Audit remaining work. [Build history](history.md) |

## Retrospective assessment of fit

Medium suited bounded comparisons and planning. Checking completion across UI, API, persistence and simulated adapters involved conflicting evidence, a good use of high effort. Long-running work benefited from repeated shell and browser checks. The user chose the direction, challenged empty screens and set the hosted-only constraint. Codex translated those decisions into edits and checks.

These are selected excerpts and retrospective links. They do not establish a one-to-one mapping between prompts and commits. Private transcripts, credentials and internal reasoning are excluded. Gemini is the application provider, separate from the coding model.

---

# Two failures that changed the result

**Following a session.** The test for showing only requests visible to the current application first failed with `404 != 200`. After the scoped session implementation, the focused run passed 17 tests. The UI can now show both the held and verified attempts together. [Session service](../../apps/gateway/sessions.py) · [Outcome tests](../../tests/test_outcomes.py)

**Charging for success.** The cost-basis and Fielddesk round-trip tests initially raised `KeyError: 'destination'`. The response needed to distinguish a successful read from a verified return. The subsequent focused run passed 23 tests. [Cost and session change](https://github.com/himanshu-sharma-dev1/Relay/commit/d1c19c8ee3e9867bbef2cef7e30d5368c2af9de7) · [Fielddesk tests](../../tests/test_fielddesk.py)

![Practice session history showing both attempts](session.png)

## Evidence and limits

- **Release exercise.** A clean archive of the application passed the disposable Chrome exercise, including the three clients, SDK starters, dataset exchange and mobile selection.
- **Earlier development runs.** PostgreSQL reported 215 tests with one skipped. Seven browser tests passed. Separate local n8n checks imported two inactive workflows, queued a parcel and read a scripted invocation receipt. No hosted n8n tenancy was tested.
- **Provenance.** Focused failures and pass counts come from local development logs before the combined commit. [Application CI](https://github.com/himanshu-sharma-dev1/Relay/actions/runs/52560917023) provides an independent run record. [Reproduction notes](hosted.md) · [Build history](history.md)
