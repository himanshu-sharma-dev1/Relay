# Relay showcase update

The material below is the original four-case release. For all seven cases, watch the [current field guide](../demos/README.md) and see [the updated evidence](decisions.md).

[Runnable release](https://github.com/himanshu-sharma-dev1/Relay/releases/tag/v0.3.0-showcase) · [Narrated walkthrough](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.3.0-showcase/Relay-Showcase.mp4) · [Evidence PDF](../demos/Relay-Evidence.pdf) · [Original eight stages](README.md)

## What changed after the first walkthrough

The first clip followed one invoice. The follow-up question was whether a reviewer could repeat the work, see what was simulated, and connect another application. The release now includes a fresh rehearsal, a guided path through four cases, public Gemini captures and a searchable [video companion](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.3.0-showcase/Relay-Field-Guide.zip). The [step-by-step guide](../demos/README.md) covers each decision and its expected evidence.

1. Extract the [source ZIP](https://github.com/himanshu-sharma-dev1/Relay/archive/refs/tags/v0.3.0-showcase.zip). With Python 3.12, uv, Node 22.17+ and npm installed, run `bash "Relay Examples.command" --rehearse` in the source folder.
2. In the paired browser choose **Guided demos → Invoices → Recheck Gemini runs**. The judge score belongs to the saved model response. The current release computes the checks again using [the same function as the hosted runtime](../../apps/projects/contracts.py).
3. Choose **Back to steps → Open IV-275**. The guided application has scripted AI, a separate store and a working HTTP connection. Correct the fictional source, then follow the approval and receipt.

## Evidence to inspect

| Recording | What happened | What a reviewer can independently check |
| --- | --- | --- |
| [Invoice](../demos/evidence/invoice.json) | Gemini copied the printed total. The judge gave 5/5. | 21,500 cents + 1,000 cents differs from 27,500 cents. Correcting the output alone fails the printed-amount check. |
| [Support](../demos/evidence/initial.jsonl) | The built-in policy routed a duplicate charge to Billing. | Read the reply and verify its policy reference. The handbook exercise uses a separate agent. |
| [DevOps outage](../demos/evidence/devops.json) and [retry](../demos/evidence/retry.json) | Generation succeeded when judging returned HTTP 503. A later run completed both calls. | Job 1, step 3 appears in the source. A missing score stays unavailable. |
| [Python and n8n CLI](../demos/evidence/parcel.json) | The same generated words received 4/5 and 5/5. | Compare the exact text, rule checks and read counts. Python had one replay. |
| [n8n editor](../demos/evidence/n8n-editor.json) | A manual run invoked the same published task and read the saved response. | Inspect the workflow in the film and [import the graph](../../examples/n8n-agent.json) with a local credential. |

The records are selected observations from synthetic inputs. The nine saved responses include two invoice records, one Support record, three DevOps records and three Parcel Desk records. Some are repeated attempts. They illustrate failure modes and cannot establish a model’s general accuracy. The offline comparison rechecks saved outputs. It cannot rerun or authenticate the historical provider request.

## Review and automation

- [Pull request 1](https://github.com/himanshu-sharma-dev1/Relay/pull/1) connects the guide, regression tests, launcher and visible evidence. The [review skill](../../.agents/skills/relay-demo-review/SKILL.md) lists the cross-application checks. The review is a first-party check with Codex. No independent reviewer endorsement is claimed.
- Rehearsal and saved Practice use separate stores, ports and session cookies. A regression check confirms a fresh launch opens the correct workspace and cleans up after exit. The guide can change views without submitting a request to a model or approving a return.
- A missing database previously raised an error during the hosted probe. A [failing test](../../tests/test_demo_probe.py) drove an actionable initialization message. [Replay tests](../../tests/test_demo_evidence.py) change a copied amount and compare the new rules with the saved result.
- [GitHub Actions](https://github.com/himanshu-sharma-dev1/Relay/actions) runs the existing verification and Compose jobs on pushes and pull requests. The browser exercise now includes the four guide targets and the [Parcel Desk script](../../examples/parcel_demo.py). The optional local n8n exercise imports both manual workflows in a temporary profile. No provider credentials go into CI.
- The [release assets](https://github.com/himanshu-sharma-dev1/Relay/releases/tag/v0.3.0-showcase) include the 37-chapter film, five individual parts, captions, a searchable offline player and the public evidence brief. Local Codex conversation material stays separate from the public release.

## Check results for the showcase build

The local SQLite run discovered 223 Django tests, with 220 passing and three skipped. The separate JavaScript suites passed nine checks. The [Chrome exercise](../../frontend/connected.e2e.mjs) covered all four guide destinations, offline comparisons, case selection, review and collection. In the standalone rehearsal check the comparison fit at 390, 768 and 1440 pixels. A deliberately interrupted read recovered through **Try again**.

The optional n8n CLI test used local version 1.123.112 and scripted responses. It imported the two exported workflows in a temporary profile. The separate hosted captures document real model calls using synthetic inputs. To check the PostgreSQL and Compose results for the release revision, open the [CI history](https://github.com/himanshu-sharma-dev1/Relay/actions).

## Scope of Codex use

The initial [commit index](history.md) covers the first 89 changes. After that snapshot, Codex helped package the [first release](https://github.com/himanshu-sharma-dev1/Relay/commit/451836d), build the [guided examples](https://github.com/himanshu-sharma-dev1/Relay/commit/2649fb9), exercise real HTTP flows, inspect screenshots, review failure cases, assemble the narrated film and check the release. The visible conversation record identifies the coding model and session settings. The hosted application calls used Gemini 3.5 Flash Lite. The narration was generated separately with Sound.
