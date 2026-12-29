# Phase 6 · Three applications connected to Relay

[Roadmap](NEXT_MVP.md) · [Previous phase](PHASE_5_AUTOMATION.md) · [Built-in projects today](PROJECTS.md) · [Connect an app](DEVELOPER.md)

## User outcome

Open a standalone application beside Relay. Submit a request in the app. Watch its execution arrive, inspect the evidence and see what the client received. A developer should be able to replace the example with their own application using the same integration contract.

## Available in this preview

Launch [Relay Examples](RUNBOOK.md#practice-apps) on port 1655. The private workspace on 1654 stays separate. Practice uses real client processes, scoped keys and HTTP calls. An isolated response adapter supplies scripted outputs, judge scores and example usage. It cannot establish Gemini availability, real latency or model quality. Use fictional inputs only.

| Open | Try | Check the outcome |
| --- | --- | --- |
| [Fielddesk Support](http://localhost:1661/?case=FD-356) | Open the blocked refund promise in Relay, choose **Compare a prompt fix**, use the example fix and run the candidate | The same evidence is used. The failed original stays blocked. The candidate is a draft. |
| [Document Intelligence](http://localhost:1663/?case=IV-275) | Set total to 225.00, save the new version and extract it. Review in Relay, approve with a reason and return to the app to collect | Relay requests the stored invoice and checks its exact revision, result and approval. The old version remains on hold. |
| [DevOps Copilot](http://localhost:1662/?case=demo-86081-1) | Compare #81 attempts 1 and 2, then inspect #82 | One failure has a named step, one rerun passes and the incomplete failure cannot be approved. |

On first launch the ten app requests include three scripted approvals with verified receipts, two waiting for review and five held. The launcher only applies its example decisions to the original, unchanged fixtures. Restarting the workspace preserves later edits. A manual decision always requires inspecting and confirming the current draft. No app sends tickets, reruns builds or makes payments.

Open [ticket FD-104](http://localhost:1661/?case=FD-104) and choose **Run routing graph**. LangGraph calls two read-only tools for the fictional parcel status and the applicable routing rule. Compare the suggested team with the assistant draft. **Inspect graph trace** opens the real callback timings. Filter to tools, open a parent span, or select **Most self time** to inspect time outside child calls. **Follow session** shows the corresponding agent run and receipt. Try FD-356 to see how the graph can agree on Billing while a refund promise still blocks delivery. The graph makes no model call and cannot approve a draft.

To investigate an actual attempt, use the private **Build monitor** and choose an attempt with job details. **Export for DevOps Copilot** downloads numbered outcomes, the attempt and run numbers, and 12 commit characters. Check this file before importing it into the separate local practice app. There are no logs, names, repo, branch or notes in it. The model input is further reduced to numbered jobs, failed step positions and conclusions. Incomplete or oversized exports are blocked. The optional public reader is a separate opt-in for a single configured public repository. Automatic private repository sync into practice is outside this preview.

[Python adapter](../examples/connected/adapter.py) · [Node ledger](../examples/connected/invoices.mjs) · [Reader checks](../apps/gateway/records.py) · [Review and verification](../apps/gateway/returns.py) · [Browser exercise](../frontend/connected.e2e.mjs)

The design below includes longer-term extensions such as a repository picker in the separate app. The launch instructions above describe the current scope.

## Shared design

Use a small React and TypeScript client with three independent routes and separately runnable examples under `examples/`. Reuse a thin Python service for the first two examples and a Node adapter for one to prove client portability. Run the examples as separate processes. Use an app-owned store for tickets, invoices and receipts. Pass a server-only client key through the SDK. Never import Django ORM models into an external example or grant an application the owner’s browser session.

| App responsibility | Relay responsibility |
| --- | --- |
| Create and store a source record with a stable ID and version | Accept the scoped invocation or trace, record its attribution and report errors |
| Decide which fields may leave the app | Show an inspectable request, frozen evidence and selected agent version |
| Render draft, held or received state | Expose generation, tool calls, local checks and model evaluations |
| Save approved work once and provide a read endpoint | Check the exact returned revision and surface discrepancies |
| Support repeated clicks and offline recovery | Match request IDs, preserve prior attempts and avoid duplicate billable calls |

The first connection uses current SDK operations. Introduce a client callback or pull-based approved-results queue in Phase 5 before promising automatic delivery. A client polling its own invocation receipt cannot by itself prove that a separate system received the result.

## Application A · Fielddesk Support

**Problem.** A support team needs a grounded draft, the right queue and a reliable review path. A customer can report damage twice under different ticket IDs.

**Build.** Begin with [the standalone client](../examples/fielddesk/desk.py), [connected Python example](../examples/fielddesk/connected.py), [dialogues](../apps/projects/dialogues.py) and [reference retrieval](../apps/projects/knowledge.py). Add a ticket list, request detail, reply composer and status timeline. The sample order catalog contains fictional references and timestamps. Keep approved replies in a local outbox.

| Step | User action | Evidence in Relay |
| --- | --- | --- |
| Intake | Submit a damaged parcel request | Ticket ID, source revision and client trace |
| Grounding | Inspect the order and handbook | Lookup span and passage about deadlines |
| Generation | Ask the support assistant for a reply | Draft, route, citation, tokens and estimated cost |
| Review | Check the deadline and required evidence | Policy assertions, judge result and reviewer decision |
| Return | Store the accepted draft | Independent receipt for the same ticket and revision |

Show a missing photo request, a duplicate charge and a follow-up question. One answer should fail in a controlled example because it promises a refund. Route it to review and capture a new case. A historical failure should remain inspectable even after fixing the prompt.

## Application B · DevOps Copilot

**Problem.** An engineer sees a failed GitHub Actions run and needs an evidence-backed starting point for investigation.

**Build.** Start with the [GitHub monitor](../apps/builds/services.py), [investigation graph](../apps/agents/graph.py) and [project sources](../apps/projects/sources.py). The app presents a repository picker, attempts, failed jobs, steps and a diagnosis panel. Begin with the existing allowlisted repository and read-only access. If the external app owns GitHub access, send only permitted normalized metadata through a separate application trace.

Keep repository inspection in the signed-in workspace until a specific read-only client permission exists. The existing agent invocation permission does not give arbitrary GitHub access. Do not pass repository tokens, raw private logs or a user session to the model.

- Open one failed attempt and pin its repository, workflow, commit, run and attempt number.
- Read the job summary and named step. Link each factual statement to an actual observation. When logs are absent, label the proposed cause as a hypothesis.
- Compare the failure with a later run. A different commit or a rerun is a distinct observation. Preserve both.
- Show a diagnosis report saved by the app and a linked Relay trace. Never rerun a build, publish a comment or merge code as part of inspection.

**What to show.** Compare a real failed step with a successful attempt. Remove the job details in a synthetic case and show the assistant withholding an unsupported claim. Use the same SDK pattern later for an opted-in PlatformOps or AgenticNOC service.

## Application C · Document Intelligence

**Problem.** A correctly extracted invoice may contain an incorrect total. The operator must be able to inspect both facts.

**Build.** Begin with text invoices, the [Node client](../examples/fielddesk/connected.mjs), [output contract](../apps/projects/contracts.py) and [receipt reader](../apps/projects/receipts.py). Put the invoice, extracted fields and arithmetic next to each other. Keep monetary values in minor units. Make a corrected input a new source revision. OCR and hosted document uploads are future capabilities.

| Input | Expected behavior |
| --- | --- |
| Balanced subtotal and tax | Show a reviewable draft. Verify the returned record only after explicit approval |
| Subtotal $215, tax $10, printed total $275 | Show expected $225 and a $50 discrepancy. Hold the return even when extraction scores 5/5 |
| Unreadable amount or unsupported currency | Preserve uncertainty and request correction |
| Client changed the invoice after generation | Invalidate the prior approval. Reinspect the new revision |
| Client returned a different invoice ID | Display conflicting evidence and leave the original unverified |

No example can authorize a payment. The final effect is a checked local record.

## Build order and reuse

1. Deliver Fielddesk Support first with a reusable server adapter and a working request timeline. Include a no-key mode that reads existing evidence and plainly labels sample inputs.
2. Build the invoice screen using the same request and return contract from Node. Compare the serialized outputs of both clients for the same schema.
3. Add the read-only build investigation. Keep the evidence path useful when a provider or repository is unavailable.
4. Give each example a **View in Relay** link to the actual trace. Resolve access on the receiving server. Let the operator return to the application using an approved origin and opaque request ID.
5. Document one short integration recipe per client only when its behavior is real. Promote common adapter code into the SDK after two examples use it.

The MVP succeeds when a visitor can understand both a verified result and a held result from the two applications on screen. All numbers and verdicts must come from that workspace’s records. Keep replay, synthetic inputs and newly generated outputs distinguishable.
