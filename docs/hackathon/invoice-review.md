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
