# Run the three connected projects

Use the private profile on a trusted single-user Mac. It keeps a separate local database, credentials and example queue. The unauthenticated sandbox on port 8765 has no access to them. Gemini requests can incur charges. Use only synthetic or approved, non-sensitive inputs. Inspect the exact source before every generation.

## Setup

From a clean repository checkout with Python 3.12, uv, Node 22.17+ and npm installed, run the following. Replace the repository argument with a repository you own. For private repositories, opt into the existing Git credential only if it can read the repository. The [monitor guide](BUILD_MONITOR.md) also explains the read-only token option.

```sh
uv sync --frozen
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python examples/fielddesk/desk.py seed
.venv/bin/python scripts/live.py --repo owner/repository --git --open
```

After setup, double-click **Relay Live.command** or use `.venv/bin/python scripts/live.py --open` to sign in on port 1654. The pairing link is single use. In **Agent lab → Set up Gemini** enter a valid key locally. This performs a small validation request. The private file is ignored by Git. No key, repository credential, local database, submitted file or generated result ships with the checkout. For a first run without GitHub, omit `--repo` and `--git`. You can work with Fielddesk or text and connect GitHub later. Opening [localhost](http://localhost:1654) forwards to the private profile on [127.0.0.1](http://127.0.0.1:1654).

For tickets and invoices alone, omit `--repo owner/repository --git`. You can also skip the CLI seed and use **Fielddesk → Load four examples**. Add a repository later by stopping the private server and restarting with the allowlist. **Take a tour** on Home walks through the saved records.

## The first five minutes

1. In **Build monitor** select a failed attempt and choose **Read jobs**. Open **AI projects → DevOps Copilot**. Select that attempt, choose **Inspect input**, then **Run with Gemini**. Confirm the failed job and step against the monitor. The model receives ordinal positions and outcomes. GitHub logs, scripts, names and tokens stay local. A failure location is a starting point. The model cannot establish an underlying cause from these fields.
2. In **Support desk** select sample-2. Inspect the shipping question and run it with the evaluation option. In **Observe** inspect the retrieved policy, reply, stage timings, tokens and estimated cost. In **Evaluate** choose **Reuse instructions**, request a shorter draft and inspect the same input again. Run and compare the two recorded outputs. Approval is manual. **Operate** can return one reviewed draft to Fielddesk.
3. In **Document intelligence** run sample-4. This invoice says USD 215.00 subtotal, 10.00 tax and 275.00 total. A faithful extraction should still fail the independent arithmetic check. Inspect the difference in Evaluate. Operate must block return even if the model judge likes the extraction. Run sample-3 for a balanced example and return it after checking the values.
4. In a second terminal, check what the separate program received. The queue survives reloads. No email, payment or repository change occurs.

```sh
python3 examples/fielddesk/desk.py list
python3 examples/fielddesk/desk.py read sample-2
python3 examples/fielddesk/desk.py read sample-3
```

The seed operation skips existing entries. If a sample already has a result, submit a fresh text file for another handoff. For a support request, write a short question to a plain text file. For an invoice, use this schema and a currency with two decimal places.

```text
Invoice INV-013
Currency USD
Subtotal 120.00
Tax 8.40
Total 128.40
```

```sh
python3 examples/fielddesk/desk.py support ./question.txt
python3 examples/fielddesk/desk.py invoice ./invoice.txt
```

Choose **Refresh projects** after depositing a file. The private queue lists up to 100 requests in filename order. Manual paste and plain-text upload support up to 6,000 characters. They have no return address. PDFs, OCR, tax compliance, international invoice formats and general accounting are outside this example.

## What is connected

| Project | Source | Computation | Independent check | Destination |
| --- | --- | --- | --- | --- |
| DevOps Copilot | GitHub Actions via previously inspected jobs | Gemini explains an observed attempt | Match saved outcome and first listed failed job and step | Local trace. Read-only monitor |
| Support desk | Fielddesk or manual text | Keyword policy lookup and Gemini reply | Required fields, route, citation and nonempty draft | Human-approved local draft for queued requests |
| Document intelligence | Fielddesk or manual text | Gemini extracts five fields | Independent line parser and integer arithmetic | Human-approved local extraction for valid queued requests |

The support check validates routing and structure. It cannot guarantee that each sentence follows policy. Ambiguous routing requires human intervention. Read the draft. The optional judge makes a separate Gemini call. Select a different available profile or keep the generation model. Two model calls can share biases.

## Interface and data handling

- The [Fielddesk client](../examples/fielddesk/desk.py) uses the standard library and a local file exchange. It has no Django imports. It writes a project and plain text to an exclusive request file under the ignored personal profile. The input ID maps to a restricted filename. Only the local manager in the configured personal workspace can use the Projects endpoint.
- GET `/api/v1/projects` returns sources, default instructions and the latest 60 accessible runs. POST `inspect` returns the bounded input and a fingerprint. POST `run` checks that fingerprint, then sends the input, task instruction, output contract and applicable policy to Google. Optional judging sends the evidence and answer again. Existing redacted Agent lab rules are distinct from these explicit project inputs.
- History stores the instruction, normalized output, stage metadata, checks, optional judge result, source label and fingerprint. An ordinary project run does not duplicate the raw request in its history. The output may repeat it. Chat transcripts, pipeline inputs, saved datasets, source documents and retrieved references have their own local storage. Treat exported JSON as sensitive. Fielddesk retains the original request and receipt on disk until you remove them.
- POST `return` requires explicit confirmation, a successful deterministic result, a queued source and a matching current fingerprint. A completed draft is created once via a local hard link and read back byte for byte. Repeating the same run is safe. A different result cannot overwrite it. The client can display the result with `read`. This file exchange assumes a trusted local filesystem and a single owner. It is unsuitable for shared tenancy.
- The daily model reservation limit applies to each attempted generation and judge call. A provider failure records a failed stage. No synthetic answer fills in a missing generation. A judge failure leaves independent checks visible.

## Trace a return into operations

For a personal workspace with no configured external reader or signed intake, Relay registers Fielddesk as the local reader. **View handoff** opens its inbox evidence, and **Trace** opens the corresponding model run. **Approvals** lists drafts and receipts alongside pipeline steps. **Plugins → Fielddesk → Probe destination** checks a file without changing the case. A complete read of zero documents is still a successful probe. The verdict depends on the deadline and the actual record.

Use **Make test case** in Fielddesk or after inspecting a connected source in AI projects. Check the suggested labels against the original source. The invoice parser reads printed values, support uses the routing policy, and a build uses the first listed failed step. Saving the dataset is explicit. The model output is never used as the expected answer.

## Reproducible verification

Run `python manage.py test tests.test_projects` for API, authorization, stale input, failure handling and handoff tests. Run `python manage.py test tests.browser_team` after building the frontend for the private pairing and responsive UI exercise. Automated tests isolate their data and stub model responses. Repeat the walkthrough with your account to verify live connectivity.
