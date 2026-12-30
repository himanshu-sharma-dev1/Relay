# Relay field guide transcript

Recorded walkthrough with edited browser captures, narrated explanations and a short on-screen setup step. Times refer to [the continuous showcase](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Showcase.mp4). Captions use numerals for amounts, times and case IDs.

[Setup and case notes](README.md)

## Overview · The product tour

### 00:00 · A perfect score?

Practice · $215 + $10 = $225. The source is $50 too high.

00:00  Would you pay this invoice? The AI gave it 5 out of 5.

00:04  Look again. $215, plus $10 in tax. That's $225.

00:10  The printed total is $50 too high. The model copied it perfectly.

00:17  This is the problem Relay solves.

### 00:20 · Build an agent

Practice · Publish a version and choose what it can read.

00:20  Relay is a workspace for engineers who need to know what happened after an AI answered.

00:28  You start with a task. Write the instructions, choose the tools, and publish a version.

00:34  For support, that might mean searching the handbook. You can check which passage the agent actually used.

### 00:41 · Follow the request

Practice · A trace shows the calls. A session connects the attempts.

00:41  When a request comes in, each bar in the trace tells you where the time went.

00:48  Was it a slow tool? A second model call? A retry from the client?

00:54  Follow the session and you can see which attempt, if any, actually reached the other application.

### 01:01 · Test a change

Practice · Compare the same inputs. Keep policy checks separate from the score.

01:01  Here's where it gets useful. Take the failures you found and save them as test cases.

01:08  Try a new prompt on those exact inputs. Did it fix the refund promise, or just improve the score?

01:15  Keep hard rules for things you can measure directly, like whether the numbers add up.

### 01:22 · Check delivery

Practice · Approval lets a client collect a draft. Verification reads it back.

01:22  A workflow can stop for a person to review the draft. But even approval isn't the finish line.

01:29  The client still has to save it. Relay reads that record back and compares it to the approved version.

01:35  Now you can ask a better question. How much did each verified result cost, including the failed attempts?

### 01:43 · Seven walkthroughs

Field guide · Three local clients, a booking app, two public APIs and a workflow. Practice uses scripted answers.

01:43  We'll check an invoice, a customer complaint, and a failed software build.

01:48  Then we'll connect a booking app and catch a seat change after a write.

01:54  We'll check a price against a live store, then verify a model listing.

01:59  Finally, we'll call one agent from Python and from a visual workflow.

## Invoices · The $50 discrepancy

### 02:05 · Launch Practice

Setup · Open the paired browser. Run from a clean release folder.

02:05  Let's start in the ledger. Imagine your finance team is reviewing a batch of invoices.

02:12  From the release folder, install the dependencies and build the interface. Then start the practice workspace.

02:19  Keep that terminal open. In the browser Relay opens, choose Guided demos, then Invoices.

### 02:26 · Check the math

Practice · The judge checks extraction. The arithmetic rule checks the document.

02:26  Select the invoice ending in 275. This is a separate application built with Node.

02:33  Expand the judge's score. The model was asked to copy the amounts exactly as printed, and it did.

02:40  But the arithmetic check failed. The total is $50 too high, so this version can't reach the ledger.

### 02:48 · Try a prompt fix

Practice · The number is on the original invoice. Both versions preserve the error.

02:48  What if we change the prompt? Choose Compare a prompt fix, then Use example fix.

02:54  Inspect the input before running the candidate. We're changing the instructions and keeping the invoice exactly the same.

03:01  Both versions agree. Changing a prompt won't fix this document. We need a corrected invoice from the user.

### 03:08 · Correct the source

Practice · For real invoices, obtain a corrected document from the issuer.

03:08  In this fictional ledger, we can simulate that correction. Select Revise, then change only the total to $225.

03:16  Save the revision. The original stays in the history. The previous extraction can't carry over to the new version.

03:22  Choose Extract fields again. This time the arithmetic passes. Now it's ready for review.

### 03:29 · Review the draft

Practice · Inspect the current record before allowing collection.

03:29  Select Review in Relay. Match the invoice number and make sure you're looking at version two.

03:35  Inspect current source. Check the client again. Add a note explaining what you checked, then approve the return.

03:43  See that status? Ready to collect. We've recorded a decision, but nothing has been saved in the ledger yet.

### 03:50 · Verify the ledger

Practice · Match the source, revision, decision and output. A recheck must not write again.

03:50  Back in the ledger, refresh from Relay. Collect the approved draft. The client writes the record to its own database.

03:57  Now Relay reads it back. The source, revision, approval and output all match. That's what verified means.

04:05  Recheck the destination. We can confirm the same receipt without creating a second entry.

### 04:12 · Count the attempts

Practice · The first version stays in the session. Practice costs are estimates.

04:12  Follow the session. We have two attempts. Only the second one earned a receipt.

04:19  Under cost and usage, filter to the document application. Even the blocked attempt counts toward the cost of a verified result.

04:26  Those prices are simulated. For a real model check, we ran this command against hosted Gemini, using the original invoice.

### 04:34 · Challenge the judge

Hosted Gemini · Choose Recheck Gemini runs to check the recorded answer offline. No ledger write.

04:34  The model returned 27,500 cents. The judge scored it 5 out of 5. The arithmetic check still failed.

04:41  The trace shows separate token counts for generation and judging. This test ends at the answer. It never touches the ledger.

04:48  So we can measure extraction quality, check the business rule, and prove delivery independently.

## Support · The refund promise

### 04:54 · A risky promise

Practice · The customer asks for a guarantee. The draft must not promise a refund.

04:54  Now imagine a customer was charged twice. Can your support bot promise a refund today?

05:00  In Guided demos, choose Support and open ticket 356. The scripted reply made a promise the agent had no authority to make.

05:08  Look for the failed rule, No refund commitment. The draft is on hold.

### 05:14 · Route the ticket

Practice · The graph can recommend Billing. It has no authority to issue a refund.

05:14  Click Run routing graph. A local graph checks the ticket and suggests sending it to Billing.

05:20  Open the graph trace. You can inspect the tools and their timings without spending a single model call.

05:27  We know who should review the request. That still gives the bot no authority to promise money.

### 05:34 · Compare the reply

Practice · The candidate fixes this example. The original request stays on hold.

05:34  Go back to the ticket. Choose Compare a prompt fix and load the example instructions.

05:41  Inspect the comparison. Check that the question stayed the same. Run the candidate, and compare it with the saved answer.

05:48  The candidate fixed the refund rule. That result applies to this test. The original reply is still blocked.

### 05:55 · Try a stale approval

Practice · The reviewer opened an older revision. A new draft needs a new decision.

05:55  What if the customer changes the question while someone is reviewing the draft? Open ticket 205 and inspect the current source.

06:02  In the other tab, revise the customer request and save it. Now go back and try to approve the older draft.

06:09  Relay rejects that approval. The old version no longer matches the source. The reviewer needs to check a new draft.

### 06:17 · Review a new reply

Practice · Check the reporting deadline before approving a reply to this customer.

06:17  For a clean handoff, open ticket 418. The customer wants to know when to report a damaged parcel.

06:24  Click Draft reply. Compare the proposed deadline with the handbook. In Relay, inspect the current source and record your decision.

06:31  Approve the return. Back in the support app, refresh and collect the reply into its local outbox.

### 06:38 · Follow the trace

Practice · Follow the related record to the decision. No email or refund was sent.

06:38  Refresh returns. The saved reply matches the decision. The client can safely recheck the destination.

06:43  Open the trace and follow the app return link. It takes you back to that specific decision.

06:50  We verified the local outbox. No real customer received an email and no payment was made.

### 06:56 · Check the policy

Hosted Gemini · A separate hosted policy test. Read the answer and its citation.

06:56  For a separate hosted test, we gave Gemini the duplicate charge question using the built-in support policy.

07:04  This time it asked for an invoice reference and declined to promise a refund. Read the reply yourself before trusting the score.

07:11  The policy check verifies the route and citation. The connected handbook agent has its own, stricter refund rule.

## DevOps · The failed build

### 07:18 · Two attempts

Practice · A failed step and a successful rerun are separate observations.

07:18  A software build failed. Someone ran it again, and it passed. Did they actually fix the problem?

07:25  In the practice guide, choose DevOps. Open build 81. Attempt one failed in job 1, step 3.

07:32  Compare it with the second attempt. The commit stayed the same. Only the outcome changed.

### 07:39 · Evidence missing

Practice · A status without job details cannot identify a failing step.

07:39  We know where the first attempt failed. We still need logs to say why.

07:44  Now open build 82. We have a failed status, but no job details. Look at the evidence check.

07:51  The report stays on hold. Without a job record, the agent should never invent a failing step.

### 07:58 · Review the report

Practice · Check that the diagnosis contains no invented failure.

07:58  Next, open build 83 and choose Analyze build. This attempt succeeded, and the job details are available.

08:05  Check the verdict against the source. A successful run should have no failed job and no failed step.

08:12  Review the report in Relay. Inspect the source again, leave a note, and approve this version.

### 08:19 · Verify the archive

Practice · This confirms a report was stored. No jobs were restarted.

08:19  Refresh from Relay, then collect the report in the client. It now has its own copy of the diagnosis.

08:25  Refresh returns to confirm the match. We archived a report. We never restarted a job or changed the deployment.

08:32  To bring in a different run, open Build monitor. Choose the attempt you want to investigate.

### 08:39 · Import an attempt

Practice · The file carries attempt results and numbered steps. Raw logs stay out.

08:39  Practice uses a sample repository. In your private workspace, you can connect a GitHub repository with read access to Actions.

08:46  Choose Export for DevOps Copilot. This file carries the job structure and results without copying the raw logs.

08:53  Import it in the client. The new local identifier keeps that attempt separate. Choose Analyze build to inspect it.

### 09:00 · A judge outage

Hosted Gemini · Rules ran. Two judge attempts failed. A later attempt completed.

09:00  Now for a real failure we hit during filming. We sent the first failed attempt to hosted Gemini.

09:08  Generation worked, but the judge returned an HTTP 503. The rules still ran. The score was unavailable.

09:15  On a fresh run, the judge responded. The answer pointed to job 1, step 3.

### 09:22 · Inspect the trace

Hosted Gemini · The report tells you where to look. The raw log is still needed to explain why.

09:22  Look at the trace. Generating a diagnosis and grading it are different calls. Either one can fail independently.

09:30  Keep both attempts, check which service failed, and inspect the original log before claiming you know the root cause.

## FlightDesk · A seat changes after the write

### 09:38 · An invented upgrade

Practice · Preview the two records without a key. Look for a changed seat, missing cabin and extra field.

09:38  The booking says 12A. The draft promises 4C, and a free upgrade.

09:44  How would you catch that inside your own app, before it sends anything?

09:49  Open Connect an app. Start with the two records side by side.

09:54  Compare the fields. Even the missing cabin shows up.

### 09:58 · Connect the app

Practice · Register one application. Store its check and trace keys privately. The example prompts for both.

09:58  Now register FlightDesk, a tiny Python app with its own booking database.

10:04  Create one key to submit checks. Use a separate key for traces.

10:09  Keep both in your local environment. Then run the included example.

10:14  The drift option simulates a bad seat mapping.

### 10:17 · The seat moved

Local Python · With --drift, FlightDesk introduces a mapping error in its own SQLite outbox after the valid revision.

10:17  Watch the first attempt. Relay flags the invented upgrade.

10:22  FlightDesk stops there. Its outgoing queue is still empty.

10:27  The revised draft has the right seat. This time the app writes it.

10:32  But wait. The app reads back 2B. Something changed after the check.

### 10:37 · Follow the read

Practice · A separate run stores the right seat. Both reads are reported by the app itself.

10:37  In Relay, the draft passed. The app read found a different seat.

10:42  Open the linked trace to see the booking query behind both checks.

10:47  Run it again without drift. Now the app reports a match.

10:52  For stronger evidence, use a separate reader to check what arrived.

## Shopify · A discount with no evidence

### 10:57 · A discount appears

Recorded example · This deliberate error tests a shopping assistant. The live API serves a fictional Shopify store.

10:57  Imagine your shopping assistant offers a discount that the store never promised.

11:02  Open Shopify in Relay. You start with a recorded product.

11:07  Switch to your private workspace to read the live catalog.

11:11  Here I'm using the public Shopify demo store, mock.shop.

### 11:16 · Read the variant

Live demo store · This GraphQL read returns a product, one selected variant, its price, currency and availability.

11:16  Choose the product handle and a variant, then click Read live.

11:21  Small, green sweatpants. 35 CAD. Available for sale.

11:26  Compare that with the example draft. I've planted two errors.

11:31  The price looks right, but the currency has quietly changed.

### 11:35 · Review the hold

Live demo store · A changed currency and an unsupported discount are separate problems. Inspect both before asking for help.

11:35  And where did this 20% discount come from?

11:38  The product record doesn't mention it. That's enough for Relay to hold the draft.

11:44  You can fix it locally with the source fields.

11:47  Or review the data and ask Gemini for a correction.

### 11:52 · Check the correction

Hosted Gemini · The original draft stays on hold until you accept a correction. The rule checks each field again.

11:52  Send those two records to the hosted model. Watch the original hold.

11:57  The proposal restores Canadian dollars and removes the discount.

12:02  Read the new listing. Then click Use proposal & recheck.

12:08  All five fields match. Save the report. Nothing was published.

## Hugging Face · Check model claims against the Hub

### 12:12 · Can BERT do that?

Recorded example · The draft is deliberately wrong. Read a public model card to check which claims the Hub supports.

12:12  A model directory calls BERT a text generator with a huge context window.

12:18  Can you trust that listing? Open Hugging Face in Relay.

12:23  Enter a public model ID, or keep this example from Google.

12:28  Click Read live to fetch the metadata from the Hub.

### 12:32 · Read the revision

Live Hub read · This read uses the public metadata API. The selected revision declares fill-mask as the task.

12:32  There's the revision. We haven't downloaded or run the model.

12:37  Check the task, the library, and the license shown on the card.

12:41  Now compare the draft. The declared task is fill-mask.

12:46  Our intentionally wrong example says text generation instead.

### 12:51 · An unsupported claim

Live Hub read · The fetched fields do not establish a context limit. Remove the claim or supply stronger evidence.

12:51  What about that claim of 128,000 tokens?

12:55  The fields we fetched don't establish any context limit.

13:00  Unexpected means we lack evidence for that claim.

13:04  Let's ask Gemini to propose a listing using only these fields.

### 13:08 · Recheck and export

Hosted Gemini · The report preserves the original hold, the proposed change and its recheck as field verdicts only.

13:08  Here's the proposed correction. The task is back, and the extra claim is gone.

13:14  Below it you can see the model, token counts, and estimated cost.

13:19  Recheck the proposal. Save both decisions without the listing values.

13:24  To try this with your own listing, change the model ID and paste your draft.

## Connect · Python, Gemini and n8n

### 13:29 · Register a project

Relay Live · Publish a Support version with judging enabled. Register Parcel Desk for test traffic.

13:29  Let's connect a brand new application. Parcel Desk needs a draft reply when someone reports a damaged package.

13:36  Start Relay Live, configure Gemini in Agent lab, and publish a Support agent with the judge turned on.

13:44  Open Developer hub. Choose Register application. Enter Parcel Desk, select the test environment, and save.

### 13:50 · Bind one version

Relay Live · Specify the application and a published version. Only the server needs a Gemini key.

13:50  Click Get starter kit. Choose Python or Node. The downloaded archive contains code, with no credentials inside.

13:57  In Client access, choose Invoke a published agent. Pick the version you just published, name the client, and create its key.

14:05  Keep that key in the client environment. The separate Gemini key stays with the Relay server.

### 14:12 · Test a retry

Hosted Gemini · One invocation, one receipt read and one replay. Keep the same request ID on retries.

14:12  Our example lives in the examples folder. Run this command from the repository root with the invocation key set.

14:19  It sends a parcel question, reads the saved answer, and then retries the original request with exactly the same identifier.

14:26  All three responses matched. The retry reused the saved result. That means we didn't pay for a second generation.

### 14:33 · Import the workflow

n8n editor · The download has no keys. Select local credentials for both HTTP nodes.

14:33  What about a workflow? Open Integration guide. Choose the workflow option on screen, and download the file.

14:40  Import the file into an instance running on the same computer. Keep the workflow inactive. We'll trigger it by hand.

14:47  Those warning triangles are expected. Both HTTP nodes still need credentials.

### 14:53 · Pause to set up

On-screen setup · Use your Relay invocation key here. Both requests go to the same local Relay instance.

14:53  In Ask Relay, choose Header Auth. Set Authorization to Bearer followed by a space and your Relay invocation key.

14:57  In Read saved receipt, select the same saved credential. Keep credentials out of the workflow file.

15:00  Check both URLs. The default port is 1654. This recording uses a separate instance on 11657.

### 15:04 · Run the workflow

Hosted Gemini · Follow the item from the trigger through the agent to the saved response.

15:04  Execute the workflow. The manual trigger passes a single item to Ask Relay. That step calls the published agent.

15:10  Watch the last node turn green. It fetched the saved receipt rather than generating another answer.

15:16  Open the node. Compare the request identifiers on the left and right. They match.

### 15:23 · Compare judges

Hosted Gemini · Two independent model assessments of identical replies. Results can vary across runs.

15:23  In a separate comparison, we ran the Python example and the same workflow through the command line. Both called hosted Gemini.

15:30  Look at the replies. Exactly the same words, but one judge gave 4 out of 5, and the other gave five.

15:37  That's a reason to keep the policy checks. Even a fluent answer and a high score deserve a second look.

### 15:44 · Trace both calls

Relay Live · An SDK receipt proves retrieval. A business outcome needs a separate destination check.

15:44  Under Client requests, you can follow each caller. A receipt here proves that Relay stored the answer.

15:51  To prove a business outcome, add a destination check, like the one we used for the invoice.

15:57  The cost view separates model work from the results you actually verified. An unanswered question should stay visible.

### 16:04 · Your first case

Field guide · Define what must be true. Keep the source, the check and the receipt.

16:04  If you're connecting your own app, start small. Pick one decision where a plausible mistake would cost you something.

16:11  Write down the rule that would catch it. Run a real request. Then ask what evidence would prove the right thing happened.

16:17  That's Relay. Follow an answer from the prompt all the way to the other application.
