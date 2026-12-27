# Verification contract and evaluation plan

[Home](../README.md) · [Architecture](ARCHITECTURE.md) · [Synthetic cases](../examples/lead_cases.json)

## Contract version 1

One case represents a synthetic source enquiry and a lookup of its destination records. The fixture clock measures seconds since submission. The trusted connector supplies completeness and freshness after reading every relevant page. A destination row contains a job ID, the source enquiry ID, branch and owner. In this fixture the required owner is any nonempty assignment. A real account can define a more restrictive rule in a new revision.

Evaluate in this order, using only records in the current workspace and connection.

| Order | Condition | Outcome | Permitted next step |
| --- | --- | --- | --- |
| 1 | Missing external key, stale evidence or incomplete lookup | unknown | Request a new read or manual matching |
| 2 | More than one distinct destination job matches the external key | duplicate | Human comparison, no automatic merge |
| 3 | Exactly one job matches and the required branch and owner are correct | verified | No write, even if a transport attempt failed |
| 4 | Required outcome is still unmet before the deadline | pending | Schedule a fresh read |
| 5 | Deadline reached and zero matching jobs | missing | Review source and provider guarantees before proposing remediation |
| 6 | Deadline reached and one job has a wrong branch or missing owner | mismatch | Preview only an explicitly supported change |

Repeated evidence for the same unchanged job is one observation for counting purposes. Conflicting versions without trustworthy ordering make the lookup incomplete. The deadline is inclusive. A delayed correct record creates a new decision revision and retains the earlier breach. A different enquiry from the same email is unrelated.

## Example investigation

The automation attempt says timeout. A fresh lookup returns one matching job with the correct branch and owner. Relay returns verified and retains the transport warning. A statement that the CRM was unavailable throughout the interval is unsupported. The only permitted conclusion is that the response was lost and the required record is now present.

## Model output contract

| Field | Validation |
| --- | --- |
| case_id and decision_revision | Must match the current authorized input |
| observations | Each fact cites one or more allowed evidence IDs. Validate the values against the cited fields |
| hypotheses | Label uncertainty and list conflicting evidence. Never overwrite the deterministic outcome |
| gaps | Identify absent, partial, stale or contradictory evidence |
| recommended_checks | Choose from read-only checks permitted for the current user |
| model_metadata | Record provider, model, prompt revision, latency and usage without raw sensitive input |

Reject malformed reports and out-of-scope citations. Treat incoming customer text as data. An instruction inside a CRM note cannot change access, call an unrestricted tool or approve recovery. Show the rule-based summary if the provider fails or the report does not validate.

## Test layers

1. **Pure decisions.** Execute all fixtures with fixed time. Add boundary cases at 299, 300 and 301 seconds, shuffled evidence, repeated reads and a changed rule revision.
2. **Adapter contracts.** Test authentication failure, pagination, rate limiting, timeout, stale replica and partial page success. Never infer a complete empty result from an exception.
3. **Database and workers.** Race two deliveries, two reviewers and two workers. Stop after a remote commit but before local acknowledgement. Verify reconciliation precedes any repeat.
4. **Permissions.** Attempt a cross-workspace evidence read and a stale approval through both an API and a task. Confirm denial and audit coverage.
5. **AI evaluations.** Use fixed tool outputs for a deterministic suite. Add opt-in live runs with a cost ceiling and repeated trials. Review unsupported claims, correct abstention and citation support. A valid ID alone does not prove the claim.
6. **Browser.** Confirm keyboard operation, recovery preview, stale approval feedback, safe refresh and read-back before resolution.

## Release report

Include commit, fixture revision, environment, source coverage, sample count, decision confusion matrix, false alerts, missed discrepancies, unknown rate, p50 and p95 verification delay, model spend and failed trials. Record the median time for reviewers to choose the correct action with and without the AI summary. Publish denominators and separate offline fixtures from real sandbox runs.

**Block release** on cross-workspace disclosure, a speculative external write, accepted stale approval, unknown-to-missing misclassification or a failing mandatory fixture. Mark incomplete experiments inconclusive. Report model failures independently so verified deterministic behavior remains usable.

## Current check

The repository check validates fixture shape, labels and links. It does not yet run a production verifier, external API, model or browser. Week 2 adds executable behavioral assertions. Keep expected outcomes independently reviewed rather than regenerating them from the implementation.
