# Phase 5 · Run AI workflows and verify n8n handoffs

[Roadmap](NEXT_MVP.md) · [Previous phase](PHASE_4_EVALUATION.md) · [Next phase](PHASE_6_APPLICATIONS.md) · [Flow builder today](PLAYBOOKS.md)

## User outcome

A support operator wants one route for routine questions and a review queue for risky replies. An engineer wants to see which step failed, whether the destination already saved the result and what a retry would do. Give both users a view of the same execution.

## Keep the existing paths clear

| Capability | Available foundation | Next extension |
| --- | --- | --- |
| Incident flow | A local graph with conditions, rehearsals, approval and incident updates | Link a recorded incident to the larger business workflow |
| Agent pipeline | Immutable revisions, conditional steps and a human stop | Embed as a typed subworkflow with a parent trace |
| n8n import | Structural, read-only preview of selected exports | Show which nodes can be mapped safely and which remain external |
| n8n invokes Relay | [Manual import](../examples/n8n-agent.json) uses the local client API | Onboard a named n8n app and link its execution ID to a trace |
| Relay invokes n8n | [Local lab](../scripts/lab.py) forwards synthetic requests to a CRM simulator | Configure an approved webhook and an independent destination reader |
| Hosted Zapier and Make | Generic HTTP contract is reusable | Add a dedicated connection only after an authenticated reachable endpoint exists |

The private workspace on 1654 and the synthetic automation lab on 8765 are separate. A healthy lab does not grant access to a published agent. An imported diagram cannot run external code.

## Execution architecture

Keep the visual canvas in [React Flow](../frontend/src/flows/Canvas.tsx). Use [the incident schema](../apps/flows/schema.py) as a reference for validation. Retain the existing incident engine. Introduce a separately versioned workflow definition for multi-step execution. A local incident action and a remote service request have different retry and approval semantics.

1. Save a graph version containing typed nodes, input mappings, allowed credentials by reference, conditions and explicit exits. Validate schemas, missing outputs, unreachable nodes, unsupported actions and bounded fan-out before activation.
2. Compile the graph into a read-only execution plan. Show input provenance, maximum tool and model calls, nodes requiring human review and possible destinations.
3. On explicit run, bind the version, workspace, actor, source revision, correlation ID and idempotency key. Persist each step before trying an external operation. A retry has a separate attempt record within the same run.
4. Route model steps through project execution and tools through the approved registry. Link their spans to the workflow. Preserve the exact outputs needed by downstream steps and redact exported values.
5. At a review step, store a proposal describing the target, proposed change, expected revision, reviewer and expiry. A stale proposal needs new evidence. A rejected proposal stops that branch.
6. After an approved write, read the receiving system independently. Update the incident and activity ledgers with the result and show the observed revision.

### Node catalog in build order

| Order | Nodes | What the editor must show |
| --- | --- | --- |
| 1 | Manual trigger, saved event, field mapping, conditional branch, finish | Input schema, preview values and named exits |
| 2 | Retrieve, agent, Gemini generation, evaluate, human review | Version, selected evidence, budget, result and reviewer |
| 3 | Approved HTTP read, MCP read, database lookup, n8n handoff, receipt check | Service identity, timeout, filtered response and retry behavior |
| 4 | Webhook trigger, bounded batch, parallel join, wait and scheduled trigger | Deduplication key, batch limits, resume time and partial failures |
| Later | Slack, Sheets or email delivery and custom transformations | Explicit permission, destination preview and evidence of completion |

Start with declarative transformations. A future Python node requires isolation, resource limits and explicit inputs. Never evaluate scripts embedded in an imported workflow.

## One concrete workflow

```mermaid
flowchart TD
  Intake[Ticket received] --> Lookup[Read order and handbook]
  Lookup --> Reply[Draft reply]
  Reply --> Grade[Evaluate route and claims]
  Grade -->|checks failed| Review[Human review]
  Grade -->|checks passed| Approve[Approve return]
  Review -->|revise| Draft[Save new draft]
  Review -->|decline| Held[Held]
  Approve -->|approved| Deliver[Call configured n8n workflow]
  Deliver --> Verify[Read client receipt]
  Verify -->|matches| Closed[Verified]
  Verify -->|absent after deadline| Incident[Assign operator]
  Verify -->|incomplete| Unknown[Recheck destination]
```

### The n8n contract

Start with a named connection. Show separate actions for testing reachability, sending one synthetic request and verifying the destination. A request carries a correlation ID, schema version and allowlisted fields. Store n8n’s execution reference when supplied. Treat the immediate HTTP response as transport evidence. A separate adapter reads the actual destination by correlation ID.

| Failure | Expected behavior |
| --- | --- |
| Timeout after a confirmed save | Read the destination first. Mark verified when the result matches |
| HTTP success but no record | Pending before deadline. Missing after a complete fresh read past the deadline |
| Unknown write and unavailable reader | Hold as unknown. Offer a read-only recheck |
| Conflicting or duplicate rows | Surface the conflict for a human. Never auto-delete a record |
| Duplicate webhook | Resolve the existing execution under the same source and key |
| Agent or judge unavailable | Preserve preceding evidence and stop or route to review according to policy |

## What to show

Start with **Flow builder → Runs** and replay an existing local decision. Use **Scenario studio → Capture returns** to reproduce the evidence rules, including the 299 and 300 second boundary. Then show a separate n8n run in the lab. In the full MVP, the operator follows one workflow across the canvas, developer request, trace, decision and final receipt. The same trace should explain an unsuccessful branch without rerunning the workflow.
