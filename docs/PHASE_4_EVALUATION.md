# Phase 4 · Evaluate changes and improve prompts

[Roadmap](NEXT_MVP.md) · [Previous phase](PHASE_3_AGENTS.md) · [Next phase](PHASE_5_AUTOMATION.md) · [Current evaluation workflow](EVALUATE.md)

## User outcome

Start from an answer that failed a check. Turn it into a reproducible case, propose a targeted prompt change, rerun the same inputs and show the cost and quality trade-off. Keep a held-out set for the final decision. A reviewer should be able to decline a candidate, explain the failure and retain the previous version.

## Try a complete comparison

1. In **Trace explorer**, pick a retained playground result, a chat turn or a dataset run. Open **Evaluate this trace**. Save a rules snapshot or inspect one model judgment. A blind pair requires two runs on the same input. Historical snapshots stay intact when labels change.
2. Use **Create labeled case**. Check the expected outcome independently. Add the tool names, expected phrase, limits and a group identifier for related requests. Prepare disjoint training, validation and final sets for the same task.
3. In **Experiments**, run the training data. Choose **Improve instructions** on a completed comparison. A missed example or a poor human rating is required. Inspect up to six examples. The [optimizer](../apps/projects/optimizer.py) receives no validation or final prompts. Use a manual edit for zero proposal calls or request up to three suggestions in one hosted call.
4. Save a proposal, compare with the prior version and review the [ranking](../apps/projects/candidates.py). A proposal must pass validation to enter its one final comparison. Release checks enforce the final result. Check affected client keys before publishing or rolling back. A key pinned to another version stays on that version.
5. Open **Trace explorer → Cost & usage**. Filter the run totals, then review the separate workspace totals for saved proposals, tool choices and [assessments](../apps/projects/assessments.py). Unmetered attempts have unknown prices. Human agreement compares the latest complete rubric to each current label. A positive result needs all three scores ≥4 and no unsupported claims.

The [dimension checks](../apps/projects/dimensions.py) distinguish missing evidence from a failure. The release gate uses exact dataset assertions. A subjective score cannot override an unsafe result. Separate test sets do not prevent semantic overlap if an author omits group labels. This is a small evaluation workflow, not statistical proof.

## Available foundation

[Datasets](../apps/projects/datasets.py) provide examples and assertions. [Experiments](../apps/projects/experiments.py) pin inputs and revisions, run a comparison one cell at a time and rescore captured answers. [Quality checks](../apps/projects/quality.py) provide release criteria. [Publication](../apps/projects/releases.py) is an explicit operation. The current [runtime](../apps/projects/runtime.py) has one optional Gemini judge with a score and reason. Human ratings are stored separately.

## Build a reusable evaluator library

Keep deterministic checks cheap and explicit. Run an optional model assessment only when the question needs judgment. Label subjective dimensions separately from exact business constraints.

| Evaluator | Evidence | First implementation | How to display a miss |
| --- | --- | --- | --- |
| Output schema | Typed response | Required keys, types and allowed values | Show missing or invalid fields |
| Correctness | Reviewed target | Exact values or task-specific tolerances | Expected and observed values side by side |
| Citation validity | Saved retrieval snapshot | Resolve reference ID and exact passage | Identify missing, unrelated or unavailable source |
| Groundedness | Answer plus retrieved text | Gemini extracts claims and flags unsupported ones | Pair a disputed claim with the passage or an evidence gap |
| Relevance | Request, answer and rubric | Grade directness and completion | Identify which part went unanswered |
| Tool use | Allowed and expected operations | Compare selected tools, duplicate calls and arguments | Show an unnecessary retry or missed lookup |
| Policy | Explicit business rules | Prohibited commitments and required escalation | Explain the blocked action |
| Completion | Destination observation | Read the exact result back from the client | Separate absent, stale, wrong and verified results |
| Efficiency | Captured usage and latency | Per-case limits and aggregate p95 | Mark missing prices and outliers |
| Human review | Operator annotation | Rating, note and reviewed run ID | Surface disagreement with the model judge |

Each evaluation record should include the evaluator version, run ID, target snapshot, verdict, evidence pointers and time. For a paid assessment also store model, prompt revision, tokens and cost. Record skipped, unavailable and malformed assessments separately. Missing evidence must remain visible in the denominator.

## Actor and judge

Use a separate model request with its own rubric and output schema. Provide only the permitted request, answer and frozen evidence. Treat quoted documents as data. The judge returns dimension scores, short reasons and cited references. Validate ranges and references on the server. A judge cannot override a failed arithmetic check, grant permission or issue a refund.

Start with Gemini 3.5 Flash Lite for both calls when selected. Label the shared model family on the scorecard. Compare the judge against a small set of independent human ratings. For pairwise comparisons, hide candidate names, vary presentation order and allow ties or insufficient evidence. Agreement with another call from the same model is weak evidence of correctness.

## The optimizer workflow

1. From **Trace explorer → Review queue**, choose failed or flagged runs for a single agent and task. Group missing fields, retrieval misses, prohibited promises, wrong routing and tool failures. Keep provider outages separate from prompt defects.
2. Convert eligible inputs into cases. Have an operator check the expected labels. Deduplicate by source and keep related variants in one split. Freeze the training, validation and final held-out sets before proposing changes.
3. Give Gemini the current prompt, output constraints and selected training failures. Ask for one to three candidate drafts with the change and its intended effect. Restrict edits to instructions. Reject undeclared variables and incompatible outputs. Preserve tools, model, permissions and secrets.
4. Show a diff in Agent studio. The user selects candidates and sees an execution budget. Run them against the same validation cases with the same evidence. Store each candidate separately from the published version.
5. Show fixed cases, new regressions, unknown results, cost per passing case and latency. Rank candidates only after hard constraints are met. If none qualify, retain the baseline and expose the failures.
6. Run the shortlisted candidate on the untouched set. Show counts and uncertainty. Ask the operator to review the publication impact, including clients pinned to the previous revision. Keep rollback available.

### Call budget example

With two cases, one baseline, one candidate and a judge on every answer, the comparison needs at most four generations and four judge calls before retries. Generating a candidate adds a separate call. An offline rescore of those saved outputs requires zero model calls. Show a lower-cost path when a proposal exceeds the remaining daily reservations. Cap retries and allow a partially completed matrix to resume without repeating completed cells.

## Code map and sequence

| Area | Build here | First increment |
| --- | --- | --- |
| Capture | [Dataset editor](../frontend/src/evaluate/Datasets.tsx) and [chat answer](../frontend/src/dialogue/Answer.tsx) | Add a source-run link and independent label review |
| Evaluators | New module inside [projects](../apps/projects/models.py) beside `quality.py` | Pure evaluators, stable version and per-case evidence |
| Model scoring | [Runtime](../apps/projects/runtime.py) and [contracts](../apps/projects/contracts.py) | Structured rubric, separate token attribution and invalid assessment states |
| Comparison | [Experiment runner](../frontend/src/evaluate/Experiments.tsx) and [scorecard](../frontend/src/evaluate/Scorecard.tsx) | Filter by failure type, compare spans and inspect paired answers |
| Candidate drafting | Agent studio and a new server-side suggestions service | Reviewable prompt proposals with a budget and immutable baseline |
| Release | [Release service](../apps/projects/releases.py) | Block stale evidence, record reviewer decision and show rollback target |

## What to show

Use a response with a valid citation and no answer. Show which checks agree and which fail. Change the required phrase in a copied dataset and rescore without generation. Then compare two actual prompt versions. There is a separate invoice example where the judge gave extraction full marks but the subtotal plus tax disagreed with the printed total. Use it to show why a single average cannot authorize a business action.

The two starter questions demonstrate the workflow. They cannot establish model quality outside those cases.
