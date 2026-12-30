# How much evidence did each decision need?

**The turning point was a question about the eight-week plan.** A console could show an enquiry, yet a search of the receiving CRM could return only part of the answer. Treating that as a complete search could lead someone to retry an enquiry that had already arrived. The release needed a way to distinguish an empty result from an incomplete one.

[Eight stages](decisions.md) · [What changed in invoice review](invoice-review.md) · [Run v0.4.0](https://github.com/himanshu-sharma-dev1/Relay/releases/tag/v0.4.0)

**[Try the score experiment offline](../../examples/Relay-Score-Replay.html)** · On GitHub, choose **Download raw file** and open the saved HTML in a browser. Start with the invoice, compare the Python and n8n replies, then remove the judge. The download uses public answers and needs no account, server or model.

## Codex during development

The recorded coding model was `gpt-6.3-astra`. Times below are in India Standard Time, December 2026. The setting and the work are recorded separately. The assessment of fit is retrospective. A timestamp by itself cannot establish who chose a setting or whether another setting would have worked better.

| Question and recorded setting | Work and stopping point | Evidence |
| --- | --- | --- |
| 27 Dec, 22:56 · Medium. What should the first console separate? | Define the original enquiry, automation attempts and receiving record before building the screens. Check the document links, example format and coverage of all six outcomes. Leave live delivery unproven. | [First revision](https://github.com/himanshu-sharma-dev1/Relay/commit/47488eb5b379b3718b7844e1358f3f71a5b9e7c6) · Its validator checked eight Markdown files and 15 synthetic cases. |
| 28 Dec, 00:04 and 00:14 · High. Did the preview really reach a CRM? | Follow the claim across the console, connector and stored records. Read another page when one is available. An incomplete response must leave the result uncertain. Historical CSV evidence must stay read-only. | [HubSpot search](https://github.com/himanshu-sharma-dev1/Relay/commit/8514e6287e0eca63be89cedc3da882b218d4b020) · [Isolated imports](https://github.com/himanshu-sharma-dev1/Relay/commit/07d6fb447314b11092a0acc08c4181e2d4beb139) |
| 30 Dec, 12:44 · Persistent session. Could a balanced invoice still be wrong? | Keep the labels fixed. Follow a mixed-currency error into a pending return. Stop when the same inputs give the expected decisions and an old uncollected approval is rechecked. | [Failing cases](https://github.com/himanshu-sharma-dev1/Relay/commit/e53f8abb1c9ca70bdf6fda6d638be267acf66caf) · [Correction](https://github.com/himanshu-sharma-dev1/Relay/commit/75a3d20eca6bff4ca7537ccde702f31821b49fe3) · 16/20 to 20/20 on a regression set. |

Medium also appeared during [work on stale evidence](https://github.com/himanshu-sharma-dev1/Relay/commit/7ea0776229122fbc4386a6809dcf61513edf88f0). The history offers no controlled comparison between settings.

**One audit, two interrupted turns.** The second high-effort turn resumed the interrupted task and contained both connector commits. The resume and the later context continuation provide no evidence of another deliberate effort choice. Five tests passed at `07d6fb4` and again at `v0.4.0` with byte-identical test files. Two use simulated HubSpot responses and three exercise the history import. Live HubSpot access remains unverified by this check. Persistent identifies a session mode and supplies no comparable effort level.

## A review where the browser had the answer

In Build Monitor a selected run could open below the list on a laptop. The old browser check verified horizontal fit, so a stacked layout passed. On 30 December, Codex repeated the inspection in Chrome with two simulated GitHub runs and selected run 18. At a 1,024-pixel viewport, the [older version](https://github.com/himanshu-sharma-dev1/Relay/commit/87c9eef) placed the inspector 15 pixels below the list. The [layout change](https://github.com/himanshu-sharma-dev1/Relay/commit/0c10bff) and v0.4.0 both placed it 12 pixels to the right. All three stacked at 390 pixels and showed two columns at 1,280.

The [new browser assertion](../../frontend/builds.e2e.mjs) checks the relative positions at five widths. It failed on the old version at 1,024 pixels and passed on the corrected revision and v0.4.0. The screen geometry answers the layout question. A claim about reviewer speed would still need a human study.

## When was another model call useful?

Gemini 3.5 Flash Lite was the application model in [nine saved responses](showcase.md). Hosted requests answered questions about provider behavior. To check whether the verifier changed, replay the saved outputs through the release rules. Regenerating the answers would change the inputs to the experiment.

- **Keep missing evidence visible.** Three captures have no judge score. A [failed judge request](../demos/evidence/devops.json) left an answer that could still be checked against its source.
- **Check the field that matters.** The [invoice](../demos/evidence/invoice.json) scored 5/5 and still failed addition. Editing just the total makes the equation balance but breaks agreement with the printed amount.
- **Check repeatability.** The [Python and n8n outputs](../demos/evidence/parcel.json) were equal. Their recorded scores differed, 4/5 and 5/5. All nine local rule results matched their respective saved outcomes, including the two invoice holds. This small set cannot measure general model accuracy.

## Would a perfect-score requirement work?

The same parcel reply received two different scores. That made a strict threshold worth checking. For this follow-up, the rule was fixed before substituting any scores. A hypothetical gate passes a 5/5, holds a lower score and abstains when the judge is missing. Compare its decision with the field checks for all nine saved answers.

| Hypothetical gate | Field checks pass | Field checks fail |
| --- | ---: | ---: |
| Pass on 5/5 | 4 | 1 invoice with incorrect arithmetic |
| Hold on a lower score | 1 Python reply with a 4/5 | 0 |
| No score | 2 DevOps answers | 1 invoice |

Then replace only the judge field with an absent result, a 1/5 and a 5/5. Across 27 replays, 19 changed the score or its availability. **Zero field checks changed.** As a control, change a correct Support route from `billing` to `general` while keeping the original 5/5. The route check fails.

The comparison uses known examples and Relay rules. A field pass is one condition for review. It cannot establish that a person would accept the draft or that the destination saved it. No new model requests were made for this experiment.

From **the current repository** with Python 3.12, run the [three follow-up tests](../../tests/test_judge_boundary.py) without installing dependencies.

```sh
python3 -m unittest -v tests.test_judge_boundary
```

These tests were added after v0.4.0. They also passed when copied into a clean v0.4.0 tree. The release, saved answers and verification logic are unchanged.

### What runs in the browser?

The standalone page changes the hypothetical cutoff and displays field results computed by Relay’s Python verifier. It can also show the result for the deliberately edited Support category. The footer links to the sources. The experiment itself runs offline.

The [snapshot checks](../../tests/test_judge_page.py) regenerate the data in memory and compare it to the page. Run `python3 -m unittest tests.test_judge_page`. After an intentional change to the public data, review the results, run `python3 -IS scripts/judge_page.py` and inspect the diff. The file and these follow-up tests are on main after the release.

## Check the release evidence

From a v0.4.0 source tree with Python 3.12, the first check requires only the standard library. The second uses the project's locked dependencies. No provider credentials are required.

```sh
python3 -IS scripts/check_invoices.py
uv sync --frozen
RELAY_DEMO=1 RELAY_AI_PROVIDER=off RELAY_AI_KEY='' .venv/bin/python manage.py test \
  tests.test_connectors.HubSpotTests tests.test_imports \
  tests.test_demo_evidence tests.test_service_checks tests.test_data_checks
```

Expect 20 matching labels and 24 passing tests. The [replay tests](../../tests/test_demo_evidence.py) deliberately alter a copy of the invoice to prove the verifier recomputes the checks. See the [baseline instructions](invoice-review.md) to repeat the old 16/20 result.

With Git history, this comparison should print nothing and exit successfully.

```sh
git diff --exit-code 07d6fb4 v0.4.0 -- tests/test_connectors.py tests/test_imports.py
```
