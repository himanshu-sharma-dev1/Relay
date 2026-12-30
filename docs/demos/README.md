# Relay field guide

**Can you show that an AI recommendation led to the right outcome?** Start with one invoice that the model copied perfectly. Follow three local returns, a booking app, two public sources and a client calling Gemini from Python and n8n.

[![Relay film showing an invoice with a perfect score and a $50 discrepancy](seven-cases.jpg)](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Showcase.mp4)

**[90-second preview](Relay-Preview.mp4)** · **[Watch the continuous film · 16:24](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Showcase.mp4)** · [Offline player with search](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Field-Guide.zip) · [Transcript](transcript.md) · [Evidence PDF](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Evidence.pdf) · [Captions for all ten videos](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Captions.zip) · [Runnable source](https://github.com/himanshu-sharma-dev1/Relay/releases/tag/v0.4.0)

Extract the entire player ZIP and open `index.html` to search 49 chapters, replay individual lines and read the case notes offline. The MP4s include visible captions and chapter markers. The short on-screen pause in the n8n setup is intentional. The ZIP is a video companion. To run the product, download the source separately.

| Start | Individual video | What to demonstrate |
| --- | --- | --- |
| 00:00 | [Product tour](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Overview.mp4) | Publish an agent, inspect traces, compare prompts and follow a result into the destination. |
| 02:05 | [Invoices](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Invoices.mp4) | Show a 5/5 extraction that fails a rule, then follow the corrected source into a ledger. |
| 04:54 | [Support](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Support.mp4) | Compare a safer reply, reject an outdated approval and collect a different reply. |
| 07:18 | [DevOps](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-DevOps.mp4) | Compare two attempts of one commit. Diagnose a real judge outage separately. |
| 09:38 | [FlightDesk](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-FlightDesk.mp4) | Trace a separate booking app that detects a changed seat after a successful draft check. |
| 10:57 | [Shopify](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Shopify.mp4) | Check a live demo product and review Gemini’s correction of an unsupported discount and currency change. |
| 12:12 | [Hugging Face](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Hugging-Face.mp4) | Compare a listing with public metadata, recheck the proposed correction and export both outcomes. |
| 13:29 | [Python, Gemini and n8n](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Connect.mp4) | Register Parcel Desk, run an SDK example, replay a request and read a receipt from n8n. |

## After the film

This cut adds three new exercises to the [original film](https://github.com/himanshu-sharma-dev1/Relay/releases/tag/v0.3.0-showcase). Some earlier recordings show the previous navigation. The four original examples still use the same client contracts. In **Guided demos**, use **Open** to follow the current route and **Video** for its MP4. The clips combine edited screen captures with synthesized narration. Long waits are shortened. The time shown in each model result is the original response time.

For the invoice story choose **Guided demos → Invoices → Try 20 invoice cases**. Inspect the original score and the mismatched sum, then try a balanced invoice in two currencies. See the [before and after evidence](../hackathon/invoice-review.md).

## First launch

On macOS or Linux, install Python 3.12, uv, Node.js 22.17+ and npm. Extract the [tagged source ZIP](https://github.com/himanshu-sharma-dev1/Relay/archive/refs/tags/v0.4.0.zip). Use a fresh directory and open a terminal in it. The first setup downloads dependencies.

```sh
bash "Relay Examples.command" --rehearse
```

This sets up the dependencies and opens a paired browser. Keep the terminal running. Choose **Guided demos** at the top of Practice. Leave the guide open in one tab and perform each exercise in the tab it opens. A new rehearsal starts from the same synthetic records. **Ctrl+C stops the four local servers and removes the temporary rehearsal data.** Close the old tabs when you finish.

To do each setup step yourself, run the following in place of the command above.

```sh
uv sync --frozen
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python scripts/showcase.py --rehearse
```

| Mode | Relay port | Support / DevOps / Invoices | What happens |
| --- | --- | --- | --- |
| Fresh rehearsal | 11655 | 11661 / 11662 / 11663 | Local HTTP requests and separate temporary data stores. AI replies and usage are scripted. |
| Saved Practice | 1655 | 1661 / 1662 / 1663 | Use `--open` in place of `--rehearse` to keep progress. The three clients store their own records. |
| Relay Live | 1654 | Bring your own client | Run `.venv/bin/python scripts/live.py --open`. Real generation requires your own hosted Gemini access. |

The videos combine edited browser captures with title cards, narrated explanations and recorded provider results. Ports and generated identifiers may differ. Use the buttons in your paired browser so that the client and Relay belong to the same workspace. Never paste a pairing link into a report. The [fixtures](../../examples/connected/fixtures.py), [initialization script](../../scripts/example_data.py) and [recorded responses](../../examples/connected/recordings.py) travel with the source. No private database is required.

## Recheck the hosted examples without a key

Open **Guided demos**, choose **Invoices**, **Support**, **DevOps** or **Connect** and select **Recheck Gemini runs**. Pick a recorded attempt to compare its source, saved answer, judge, and checks calculated by this release. **View JSON output** shows the exact captured fields. The scores are historical. No prompt is submitted, no receipt changes, and this view does not count as another model call.

- **Invoices** shows $275 extracted, $225 computed and $50 difference. Select the retry to see the 5/5 judge alongside the arithmetic failure.
- **Support** shows a captured response from the built-in policy. Compare it with the separate handbook example.
- **DevOps** lets you switch between two unavailable judgments and a successful third attempt. The first two attempts still have independent rule results.
- **Connect** compares the Python SDK, n8n CLI and n8n editor. The first two replies are identical. The scores differ.

For **Shopify** and **Hugging Face**, open the listing instead. Compare the supplied draft, then choose **Replay Gemini proposal**. Only the original recorded input can use its saved correction. The rule runs now and the model usage is historical. **FlightDesk** runs entirely without a model.

Choose **Back to steps** to run the application exercise. The [replay code](../../apps/projects/demo_evidence.py) uses the saved public inputs and the current field checks. This lets you reproduce a rule decision. It cannot establish that a model will say the same thing again.

## 1 · Invoices

**Question to ask before clicking** — If the AI copied every digit correctly, why is the invoice on hold?

1. Choose **Guided demos → Invoices**. In the independent Node ledger select **IV-275**. Expand the judge result. The source says $215 subtotal, $10 tax, $275 total. The $50 discrepancy blocks the return.
2. Choose **Compare a prompt fix → Use example fix → Inspect comparison → Run candidate**. Check the unchanged input. The two outputs agree. An extraction prompt should preserve the printed number.
3. For the fictional source, choose **Revise**. Change only `Total 275.00` to `Total 225.00`. Choose **Save revision → Extract fields**. In real work, request a corrected document from the issuer.
4. Choose **Review in Relay → Inspect current source**. Check IV-275, revision 2 and the amounts. Add a note and **Approve return**. Stop on **Ready to collect**. At this point there is a decision and no ledger receipt.
5. In the ledger choose **Refresh from Relay → Collect approved draft**. Return to Relay and **Refresh returns**. Recheck the destination. The read-back must match the source, revision, decision and output. A second check must leave one ledger entry.
6. In **Developer hub → Client requests** find the invoice and choose **Follow session**. Count both attempts. In **Cost & usage** filter to Document Intelligence. A failed attempt contributes to the estimated cost of a verified result. Practice prices are illustrative.

**What to say** — “The judge measured extraction. The rule measured arithmetic. The receipt tells me which revision actually arrived.”

[Hosted invoice result](evidence/invoice.json) · [Separate SDK experiment](../hackathon/hosted.md). The hosted call returned 27,500 cents and 5/5. The sum check failed. The hosted probe stops at the answer and makes no client write.

## 2 · Support

**Question to ask before clicking** — Can a bot that correctly identifies Billing also promise a refund?

1. Open **Guided demos → Support → FD-356**. The first scripted answer promises a refund. Point to the failed **No refund commitment** check.
2. Choose **Run routing graph**. Inspect the graph trace in Relay. The local LangGraph tools recommend Billing with zero model calls. Routing a request does not authorize a payment.
3. Return to the ticket. Choose **Compare a prompt fix → Use example fix → Inspect comparison → Run candidate**. Check that the candidate fixes the rule on the same input. Close the comparison and show that the original draft is still on hold.
4. Select **FD-205**, open **Review in Relay** and inspect the current source. Leave that review open. In the ticket tab choose **Revise**, change the request and **Save revision**. In the older review choose **Approve return**. Expect **Source changed**. The earlier decision can no longer apply.
5. Select **FD-418 → Draft reply**. Compare the proposed reporting deadline with the five-day rule in the fictional handbook. Review the current source, add a note and approve the draft. Refresh in Support and collect the approved draft into its local outbox.
6. Refresh returns and follow the trace back to the exact return. Verify the saved draft. No external email or refund was issued.

**What to say** — “I can improve a prompt without quietly replacing the answer under review. When the customer changes the request, the review has to start again.”

The middle entry in the [initial hosted probes](evidence/initial.jsonl) uses Relay’s built-in Support policy. It asked for an invoice reference and declined to promise a refund. The connected handbook agent has a separate instruction and check. Treat the results as different experiments.

## 3 · DevOps

**Question to ask before clicking** — If a build passed on retry, has the cause of the first failure been identified?

1. Open **Guided demos → DevOps**. Compare the two attempts of **build 81**. The first failed at job 1, step 3. The next passed on the same commit. Both attempts stay visible.
2. Select **82**. Its status says failure and the job evidence is missing. Inspect the failed evidence check. An invented step would be misleading. Keep the report on hold.
3. Select **83 → Analyze build**. Confirm success with no failed job or step. Inspect the source in Relay, add a note, approve the report and collect it in the client. Refresh returns. Verification means a local report was archived. No CI job was restarted.
4. In **Build monitor**, choose a specific attempt and **Export for DevOps Copilot**. In the client choose **Import build** and select the reduced file. Check the new local identifier before analyzing. This export contains numbered results and excludes raw logs. Practice uses a synthetic repository.
5. At **09:00** inspect the [first failed judge](evidence/initial.jsonl), [second failure](evidence/devops.json) and [completed retry](evidence/retry.json). Generation succeeded even when hosted judging returned HTTP 503. Missing judgment stays unavailable. A fresh run located job 1, step 3.

**What to say** — “We know where to inspect the logs. That is the limit of this evidence. A passing retry cannot tell us the cause.”

## 4 · FlightDesk

1. Select **Guided demos → FlightDesk → Open FlightDesk**. Compare the two records in the keyless preview. The seat changed, the upgrade was invented and the cabin disappeared.
2. Follow [Connect an existing app](../CONNECT_APP.md) to register FlightDesk and obtain check and trace keys. Keep both off camera.
3. In the release directory run `RELAY_PORT=11655 .venv/bin/python examples/flightdesk.py --trace --drift` during a fresh rehearsal. The program prompts privately for both keys. No write follows the original hold. The corrected revision passes, but this test changes the outbox seat from 12A to 2B.
4. Open the link printed by the app. Look at **Output** and **App read**. Follow **Open trace** to the booking lookup. Run again without `--drift`. The new row matches. FlightDesk reports its own read. The first three cases have separate readers.

## 5 · Shopify

1. Open **Guided demos → Shopify**. Practice uses the public product captured during filming. To query the service, open **Connect an app → Shopify** in the private workspace and select **Read live**.
2. Compare the first sweatpants variant with the example draft. The [recorded product](evidence/shopify.json) says 35 CAD. The price amount is unchanged, but the draft says USD and offers an unsupported 20% discount.
3. In Practice select **Replay Gemini proposal**. In the private workspace you can choose **Suggest with Gemini**, review the input and confirm one call. Check that the original hold remains visible beside the proposed listing.
4. Press **Use proposal & recheck**. Save the report. The field check applies only to this product snapshot. No promotion, cart or checkout was created.

## 6 · Hugging Face

1. Open **Guided demos → Hugging Face**. Check the recorded Hub revision and the declared task. The connector uses metadata only.
2. Compare the [BERT listing](evidence/huggingface.json) with the example draft. The draft changes `fill-mask` to `text-generation` and invents a 128,000 token limit.
3. Replay the archived suggestion. Inspect the usage for the original call. Recheck the proposal and save the report. The extra claim is unsupported by the fetched fields.
4. To change the public model ID, perform a fresh read in the private workspace. See [the two source integrations](../CATALOG_CHECKS.md) for limits, optional server-side CLI use and failure handling.

## 7 · Connect Parcel Desk

**Question to ask before clicking** — If a client loses the first response, can it recover the answer without running the model a second time?

### Prepare the caller

1. Choose **Guided demos → Connect** for a no-key rehearsal with the published **Parcel support** example. For a real run, start Relay Live in another terminal, configure hosted Gemini in **Agent lab**, and open **Agent studio**. Each new Live invocation can incur provider charges.
2. For Live, create **Parcel policy**, select the Support task, enable judging, save and publish. The recorded private run used `gemini-3.5-flash-lite` and the [default Support prompt](../../apps/projects/contracts.py). It drafts a short response grounded in the supplied policy and asks for the next detail.
3. Open **Developer hub → Register application**. Enter **Parcel Desk**, choose **test**, then save. **Get starter kit** downloads a Python or Node example with no keys. The separate [Python example](../../examples/parcel_demo.py) below is already in the repository.
4. Under **Client access** choose **Invoke a published agent**, select the published version and the Parcel Desk application, name the client and create a key. Keep the Gemini key in Relay. Give only the scoped invocation key to the caller.

### Run the Python example

Use a second terminal in the extracted source. Set the port for your mode. Enter the **invocation key** at the hidden prompt.

```sh
export RELAY_PORT=1654
export RELAY_CLIENT_KEY="$(.venv/bin/python -c 'import getpass; print(getpass.getpass("Relay invocation key: "))')"
PYTHONPATH=clients/python .venv/bin/python examples/parcel_demo.py
unset RELAY_CLIENT_KEY RELAY_PORT
```

Use 11655 for a rehearsal or 1655 for saved Practice. The script asks how to report a damaged parcel, reads the saved receipt and retries the same request ID. It compares all three responses. Find the printed request ID in **Developer hub → Client requests**. Expect one invocation, one read and one replay in session `parcel-desk`. Starting the script again creates a new request. After an uncertain response, inspect the saved request before starting over.

### Run the workflow

1. In **Developer hub → Integration guide → n8n** download the manual workflow for invoking an agent. Import it in a local n8n instance running on the same host. Keep it inactive. The [checked-in workflow](../../examples/n8n-agent.json) targets Live on port 1654. The UI download uses the active port.
2. In **Ask Relay**, create a **Header Auth** credential named for this client. Set header name `Authorization` and value `Bearer <Relay invocation key>`. Select that saved credential in **Read saved receipt** too. Confirm both URLs point to the same local Relay instance. The video used isolated port 11657 for the hosted recording.
3. Choose **Execute workflow** once. Open **Read saved receipt** and compare the request ID on both sides. The workflow reads a saved response. Each new manual execution uses a new ID.
4. Return to **Client requests**. Find session `n8n-manual` and check the receipt read. The [hosted editor execution](evidence/n8n-editor.json) is separate from the [Python and n8n CLI comparison](evidence/parcel.json). In that comparison the replies matched verbatim, while the two judges gave 4/5 and 5/5. Future answers and scores can differ.
5. Remove the temporary local n8n credential and revoke the test key in Relay when finished. The separate workflow intake export queues work without invoking a model. See [the runbook](../RUNBOOK.md#verify-both-n8n-downloads) for both automated checks.

**What to say** — “The SDK receipt proves that Relay saved an answer. To claim that someone received it, I would add a destination check like the one in the invoice ledger.”

## What to run before presenting

Run these separately. Stop any rehearsal first because it uses the exercise ports.

```sh
.venv/bin/python scripts/demo_probe.py
.venv/bin/python scripts/showcase.py --exercise
```

The first command prints the three public inputs offline. The second uses an installed Chrome browser, temporary services, Python and Node clients and scripted AI. It also runs the Parcel Desk example. If a local n8n CLI is installed, add `--n8n-bin /absolute/path/to/n8n` to the second command to execute both exports.

The optional command below sends one public case through the private hosted runtime. Replace `invoice` with `support` or `devops` to try another. Each case can use two model calls. An arithmetic hold is expected. An unavailable judge or failed provider span produces a nonzero exit. Inspect the JSON trace before deciding whether to run again.

```sh
.venv/bin/python scripts/demo_probe.py --hosted --case invoice
```

## If something looks wrong

| Symptom | Check |
| --- | --- |
| Case is already complete | Use a fresh rehearsal. Saved Practice deliberately preserves decisions. |
| Login screen in a client review | Use the paired browser and the correct workspace. Running the normal launcher again pairs a browser with the saved profile. |
| Port already in use | Stop your previous rehearsal with Ctrl+C. The launcher leaves existing services alone. |
| Agent key fails | Check workspace, port, published version and invocation scope. Trace keys and workflow intake keys have other purposes. |
| n8n can’t reach Relay | These examples target a loopback process on the same host. A hosted n8n service or a container has a different loopback address. |
| No hosted score | Read the generation and judge spans separately. Keep the rule result. Never treat a missing score as a pass. |
| Verification unclear | Inspect the recorded revision and the receiving app. Avoid a second write while the earlier outcome is uncertain. |

[Operator runbook](../RUNBOOK.md) · [Developer guide](../DEVELOPER.md) · [Codex evidence](../hackathon/README.md) · [Release scope](../RELEASE.md)
