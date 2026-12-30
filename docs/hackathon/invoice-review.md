# Invoice review · 30 December 2026

## What would make a perfect extraction unsafe?

The 5/5 [hosted example](../demos/evidence/invoice.json) reproduced a bad sum. The stronger question is whether Relay can distinguish a bad document from a bad extraction when the numbers *do* add up. A reviewer should be able to change their mind based on the source.

| Decision made before changing the verifier | Reason |
| --- | --- |
| Lock [20 input, output and expected decision triples](../../examples/invoice_cases.json) and [test the existing code](../../tests/test_invoice_decisions.py) | Both letting a bad result reach review and blocking a valid one matter. Seven labels expect review. Thirteen expect a hold. |
| Keep one unmodified hosted example and mark the other 19 as constructed | A new judgment on a changed prompt cannot isolate a parser defect. Only the first case has a recorded model score. |
| Follow a failure into [the SDK](../../tests/test_returns.py) and [Fielddesk](../../tests/test_fielddesk.py) | A parser-only change can leave an older, uncollected approval eligible for release. Preserve historical evidence. Recheck a pending return before writing. |
| Require the same checks in the app and a Python-only replay | Reviewers should be able to reproduce the decisions without a key or an account. A second implementation in JavaScript could disagree with the deployed rule. |

## Run against the published baseline

The parent revision is [v0.3.0-showcase](https://github.com/himanshu-sharma-dev1/Relay/tree/cbcc38a6daa828fcdfffca5fd8a94febd14d85a1). This test-first revision preserves its verifier. From this revision's root, use Python 3.12 and run the following.

```sh
python3 -m unittest tests.test_invoice_decisions
uv sync --frozen
RELAY_DEMO=1 RELAY_AI_PROVIDER=off .venv/bin/python manage.py test tests.test_invoice_decisions tests.test_returns tests.test_fielddesk
```

The first run matched 16 of 20 labels. Wrongly admitted to review were `currency`, `duplicate` and `typo`. A valid invoice with Windows line endings, `crlf`, was incorrectly held. In the SDK test, the balanced USD document with a EUR subtotal reached `review`. The simulated prior approval remained collectable. Fielddesk still advertised an older inconsistent invoice as ready.

The cases are synthetic regression checks selected for these failure modes. Their pass count cannot estimate real-world accuracy, acceptance rates or a financial return. The expected action is permission to **request review**, never a payment authorization.

## How the work was bounded

For this pass the local session reports `gpt-6.3-astra` and a persistent session. It supplies no numerical reasoning effort for this pass. Use Codex for source tracing, writing the first failing tests and checking the implementation against them. Run the policy comparison with ordinary Python. Keep model calls out of the comparison. Escalate verification from unit tests to the SDK and client stores when a decision can leave Relay. Require a real hosted observation only for claims about hosted behavior. Keep it separate from scripted delivery tests.

**Stop conditions** · All fixed labels agree, both positive and negative controls work, a rejected result cannot be collected, earlier verified receipts remain observable, and a fresh checkout reproduces the result. Record any failure or unresolved scope instead of discarding cases.

## Verification after the change

[Failing tests and labels](https://github.com/himanshu-sharma-dev1/Relay/commit/e53f8abb1c9ca70bdf6fda6d638be267acf66caf) · [Parser](../../apps/projects/invoices.py) · [SDK handoff](../../apps/gateway/returns.py) · [Fielddesk](../../apps/projects/sources.py) · [Offline tool](../../scripts/check_invoices.py)

The old parser counted only lines it could already parse. It skipped a malformed second field, discarded currency prefixes and failed on CRLF endings. The revised parser counts labeled lines before interpreting values. A conflicting prefix fails a named rule. The corrected parser is shared by live generation, suggested dataset labels and the offline check.

| Same 20 labeled examples | Matched | Wrongly sent to review | Wrongly held |
| --- | ---: | ---: | ---: |
| Showcase verifier before the change | 16 | 3 | 1 |
| Updated verifier | 20 | 0 | 0 |

The SDK and Fielddesk also recheck an undelivered invoice against the current source. The previous report and earlier decisions remain intact. A receipt that already exists can still be compared with the original approval. The new tests simulate earlier approvals explicitly.

### Reproduce without dependencies

From a checkout with history, use Python 3.12 and a POSIX shell. The following creates a disposable directory with the original verifier and the same labeled cases. It runs the current comparison script against both versions. The baseline should exit 1 with four disagreements.

```sh
python3 -IS scripts/check_invoices.py
old=$(mktemp -d)
git archive e53f8ab apps/__init__.py apps/projects/__init__.py apps/projects/contracts.py examples/invoice_cases.json | tar -x -C "$old"
mkdir -p "$old/scripts"
cp scripts/check_invoices.py "$old/scripts/"
cp apps/projects/invoice_review.py "$old/apps/projects/"
(cd "$old" && python3 -IS scripts/check_invoices.py)
```

To test your own five-line input in the [documented format](../PROJECTS.md), save the extraction as one JSON object with fields `invoice`, `currency`, `subtotal`, `tax` and `total`. Amounts are integer minor units. Use `python3 scripts/check_invoices.py --check source.txt output.json`. This returns 0 for eligible for review, 1 for hold and 2 for invalid input. It prints the checks and verdict without echoing the document. It does not evaluate a destination, general tax law or a model's accuracy.

### Get a human check

Use `python3 scripts/check_invoices.py --html review.html` or open **Try 20 invoice cases** in the Invoices guide. Give each volunteer the file and start at **Try a timed review** before they explore. Ask one person to take A and the other B. Four items per person show the independent checks, four do not. Order B swaps assistance on the same cases. A human still decides when a draft may proceed to review.

Participants can download a JSON file of anonymous decisions and elapsed times. With their permission run `python3 scripts/check_invoices.py --trials relay-review-A.json relay-review-B.json`. Check errors as well as times. The export cannot verify who participated or remove learning effects. Record protocol deviations. Small convenience samples are exploratory. Automated browser exercises are software tests and must stay out of human results.
