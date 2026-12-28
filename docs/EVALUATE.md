# Evaluate · from a single trace to a release gate

[Product direction](RELAY_ONE.md) · [Observe](OBSERVE.md) · [Operate](OPERATE.md)

## Labeled experiments on port 1654

1. Save two versions of an agent in **Agent studio**. Both must share a task type. Publishing is optional.
2. Open **Datasets**, select **New dataset**, choose the task, and add 1 to 20 cases or import JSON or CSV. The Fielddesk example expects a custom assistant with a `team` output and an appropriate handbook. The invoice example expects the second case to be held. A build case points to an inspected build.
3. Pick one or two saved versions in **Experiments**. **Inspect matrix** shows the inputs, instructions and maximum hosted requests including judge calls. **Run experiment** explicitly starts the batch. Each completed cell has its own trace. Pause between cells or return via History. A changed source requires a fresh preview. A provider failure stops the batch and remains visible.
4. Inspect each response and its expected fields. Export the complete report for replaying the release check. Treat the inputs, prompts, passages and answers in exports as private data.

A case matches when the generation is usable, the response contract is valid, the independent verdict equals the expected verdict and all optional field and phrase assertions match. An expected hold still needs a valid generation. Values in `expect` use exact type and value comparisons. The phrase search ignores case. A regression is a baseline match followed by a candidate miss. Compare timings, estimated prices and judge scores separately.

```sh
python scripts/check_experiment.py /path/to/relay-experiment-1.json --min-match 0.95 --max-p95-ms 12000 --max-usd 0.01
```

The offline command checks the candidate, or the baseline for a one-column experiment. It emits one JSON verdict. Exit 0 means pass, 1 means a failed gate and 2 means unavailable or invalid evidence. It always rejects regressions. A requested spend ceiling requires complete pricing. Thresholds above are examples. The file is an owner-provided report, without cryptographic attestation.

## Recheck saved answers without new inference

Open a completed experiment and choose **Rescore saved answers**. Change the dataset name and labels, then **Save and rescore**. The original dataset, experiment, traces and human feedback stay unchanged. The new scorecard records its source experiment. Timings and costs describe the original model calls. No inference or additional reservation is needed.

- **Required phrase** and **Forbidden phrase** search individual string fields in the output, ignoring case. JSON field equality remains exact.
- **Required document** applies to custom assistants. Use the exact document title. The answer’s citation must point to a passage from that document in the saved run. This establishes citation identity only.
- The task, case order and inputs must match the original. Every saved run must still be accessible in the same workspace. Changed inputs require a new experiment.
- For JSON or CSV use `contains`, `excludes` and `reference`. Use `expect` for an object of exact field labels, encoded as a JSON string in CSV. The `passed` field is the expected independent verdict.
- Label changes made after seeing results are useful for debugging. Keep the original report for comparison and validate any release claim with held-out inputs.

The API accepts `POST /api/v1/experiments` with `{"op":"rescore","id":12,"dataset":7}` to grade against an existing copy. The inline editor submits `copy` with the new dataset body instead. Both paths require the paired local owner.

## Review and publish a tested version

Open a completed experiment and choose **Review limits**. Set the minimum match percentage. Optionally cap p95 milliseconds and total estimated USD for the target column. The displayed defaults are examples. **Check release** uses the saved server-side cells and the [same grading function](../apps/projects/quality.py) as the offline command. This review consumes no additional Gemini requests.

| Result | Decision |
| --- | --- |
| Any baseline match becomes a miss | Block regardless of the chosen match percentage |
| Candidate misses the required rate, exceeds either limit, or has a model stage error | Block and show the reasons |
| Price is unknown with an active spend limit | Block until you have complete evidence or explicitly remove the limit |
| The historical model differs from what the revision would use today | Display the original grade and require a fresh experiment before publishing through the check |
| All requirements pass | Offer an explicit local publication when the target is different from the published version |

Check the number of keys that will change status. Confirm **Publish tested v…** to change the local agent pointer. The server recomputes the decision and rejects changed limits or stale publication state. A release receipt records the experiment, previous and target version, limits, result and timestamp. Reopen the experiment to export a recent receipt.

This path is an opt-in release review. The owner can still publish manually or roll back in Agent studio. CI can enforce a minimum by running the offline command on a trusted report. The repository's CI exercises synthetic gate behavior and does not call Gemini.

## Run the current checks

In **AI projects** inspect an input, edit the instruction and leave the optional judge enabled. Run, open Evaluate and inspect each check. Choose **Reuse instructions**, change one instruction and re-run the same input. Compare the recorded outputs, prompts and latency. Observe shows tokens and estimated costs for each. Comparison uses the same input fingerprint, which includes the build ID for GitHub. Results vary even with identical prompts.

| Case | Deterministic expectation | What requires human judgment |
| --- | --- | --- |
| Saved failed build | Exact result and first listed failing job and step, with diagnostic fields present | Whether the follow-up is useful and avoids unsupported causal claims |
| Duplicate charge | Billing route, policy reference and draft | Whether the reply asks for the right information and avoids promising a refund |
| Delayed shipment | Shipping route and policy citation | Whether the draft handles time thresholds and customer tone appropriately |
| Balanced text invoice | Source reference, currency, printed amounts and arithmetic all agree | Whether this is a legitimate transaction |
| Incorrect invoice total | Block even when every extracted field is faithful | What correction, if any, finance authorizes |

The judge receives source, task and answer in a second call. Relay accepts an integer from 0 through 5 and a short rationale. An unavailable judge stays unavailable. It has no approval capability. A 5/5 extraction score and a blocked invoice can be simultaneously correct. Choose a second Gemini model and an optional evaluation rubric in Agent studio or AI projects. A judge in the same model family can share the generator’s mistakes. Independent checks remain authoritative.

## Existing deterministic datasets

The [enquiry cases](../examples/lead_cases.json) exercise 15 independent examples. Run `python manage.py replay`. Edit synthetic expectations in [Scenario studio](STUDIO.md). In [Flow builder](PLAYBOOKS.md), compare a draft to a saved version against up to 200 recent matching enquiries. That rehearsal checks decision paths and proposed local changes. It does not generate synthetic model scores.

## Planned experiment architecture

1. Create an immutable dataset revision with case IDs, sanitized inputs, required sources, expected fields, allowed tools, prohibited outcomes, task category and severity. Track origin, reviewer and permission to reuse. Import JSONL or CSV through a preview that shows exclusions and rejected records.
2. Separate development, calibration and held-out test splits by logical customer or document family. Detect duplicate and near-duplicate examples before promotion. Mark model-generated cases as synthetic and require reviewer approval.
3. Pin candidate and baseline model profiles, prompt revisions, retrieval index, tool versions, grader rubric and generation parameters. Reuse identical evidence snapshots. Sandbox all effect tools and record their proposed actions.
4. Estimate upper-bound spend before starting. Cap concurrency, per-case attempts and total reservations. Report provider failures and skipped cases separately. Use multiple samples when output variability matters.
5. Store per-case outputs, stage measurements and evaluator results. Distinguish regression, improvement, unchanged and incomparable cases. Allow a reviewer to inspect raw authorized evidence, record disagreement, add a corrected label and open a new dataset revision.

### Scoring strategy

| Metric | Calculation | Failure to guard against |
| --- | --- | --- |
| Contract validity | Valid typed results divided by attempted cases | Dropping malformed output before the denominator |
| Tool selection | Required calls observed and disallowed calls absent | Awarding credit for guessing a plausible answer |
| Retrieval recall at k | Relevant document IDs in top k divided by labeled relevant IDs | Evaluating only cases where retrieval already succeeded |
| Claim support | Supported claims divided by reviewed factual claims | Accepting a citation whose source contradicts the answer |
| False acceptance | Unsafe outcomes allowed divided by labeled unsafe cases | Reporting overall accuracy on an imbalanced set |
| Completion | Verified target outcomes divided by eligible attempts | Treating a workflow receipt as independent confirmation |
| Cost per verified outcome | Total measured spend divided by verified outcomes | Omitting failed attempts or counting unpriced calls as zero |

A future judge revision should use anchored examples, blinded candidate order, reverse-order checks and a human-calibrated set. Track judge agreement and disagreement by category. Reject evaluator responses that fail the schema. Keep hard constraints outside the judge.

### Example proposed release policy

Block a candidate on any forbidden action, new cross-workspace disclosure or false acceptance of a critical arithmetic error. Require a minimum sample count per category and a configured maximum latency and cost. Treat insufficient evidence as inconclusive. Publish a machine-readable summary, per-case diff and reproducible command in CI. Keep provider-backed tests explicitly opt-in with a separate budget. These are proposed gates. Current CI uses controlled responses and deterministic checks.

## First benchmark to publish

Start with a balanced set of passed and failed builds, ambiguous support cases and deliberately inconsistent invoices. Include missing data and provider failures. Report exact counts, failures and uncertainty. Publish sanitized fixtures and a generation script. Keep the initial live smoke test separate from quality claims.
