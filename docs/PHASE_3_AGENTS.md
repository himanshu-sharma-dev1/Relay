# Phase 3 · Build an agent and inspect its tools

[Roadmap](NEXT_MVP.md) · [Previous phase](PHASE_2_CLIENTS.md) · [Next phase](PHASE_4_EVALUATION.md) · [Current agent guide](BUILD.md)

## User outcome

A developer can take a failing support question into a playground, see the precise prompt and references, exercise one tool independently, compare two outputs and save a version for evaluation. A reviewer should be able to explain which input changed before approving another call.

## MVP status

Open [Agent studio](http://127.0.0.1:1654/?view=agents). **Try agent** can reuse private opt-in inputs, questions and dataset rows. **Compare** shows stored matching pairs and runs inspected version pairs. A saved baseline is eligible only for its original version and input signature. A distinct hosted selection step chooses among enabled reads, with a maximum of three choices and a 30-minute signed scope. The final generation still requires a separate input inspection. No model decision authorizes delivery.

**Tools** renders typed forms for five read tools. Try `PKG-104` in the synthetic orders ledger, then discover the local MCP server, check the schema, approve it and read the same reference through the process boundary. Approval is scoped to the workspace and exact contract. Disabling a read or changing its schema prevents later calls. The server definition is fixed in [mcp_reads.py](../apps/projects/mcp_reads.py). The browser cannot register arbitrary servers or commands. The [server example](../examples/fielddesk/orders.py) uses the official Python MCP package and contains no model.

In Agent chat select **Conversation memory** to choose up to four checked answers. Start a linked chat with another revision of the same agent to carry only that selection. The original thread and archive state remain unchanged. Only explicit replay opt-in retains a new standalone playground input. Existing trace records without input data cannot reconstruct the original request.

## Current boundary

The [agent registry](../apps/projects/registry.py) saves immutable revisions with instructions, fields, tools, model settings and attached document IDs. The [execution service](../apps/projects/execution.py) inspects the source and executes selected reads. The version defines the permitted reads. Agent selection is optional in the playground. The [investigation graph](../apps/agents/graph.py) separately supports bounded agent decisions. [Pipelines](../apps/projects/pipelines.py) support two to five steps, conditions and human review. The [MCP server](../clients/python/relay_sdk/mcp_server.py) exposes scoped Relay tools to a local client. MCP client discovery currently targets the parcel server. Additional server contracts need a trusted backend adapter.

## 1. Put the playground inside Agent studio

Keep Compose, Try agent, Versions and Compare together. Add an input selector to [Try agent](../frontend/src/workbench/TryAgent.tsx) with manual text, saved trace, dataset row, Fielddesk request and eligible GitHub attempt. Show the source revision and explain when a build cannot be reopened.

- **Input** holds typed variables, expected fields, source text and optional checked chat turns. Keep the original source read-only and offer an editable copy.
- **Instructions** shows template and rendered prompt side by side. Highlight missing variables and validate the output schema before spending quota.
- **Context** lists retrieved passages, their IDs, retrieval order and reasons for exclusion. Show the prompt budget and the visible prior turns sent to the provider.
- **Run** shows generation and judge models, output cap, estimated calls, remaining daily reservations and an explicit start button. Limit advanced options to settings supported by the selected provider.
- **Result** exposes output, validation decisions, tools, cost, latency and an exact trace. Allow an operator to save the response as an example with independent labels.

Use hosted `gemini-3.5-flash-lite` as the preferred default for new work when available. A saved revision with an explicit model keeps that pin. To change it, create a revision and compare it. Show an unavailable-model error with a deliberate retry or model change. Never start a local model as fallback.

### Compare fairly

Freeze the input, variables, tool results, retrieved passages and memory selection for a prompt-only comparison. Use [Compare](../frontend/src/workbench/Compare.tsx) for the instruction diff and add a paired output view. If tools or retrieval settings differ, label the comparison as a full configuration change. Reuse a captured baseline only when its inspected input and revision match. Keep both results even if one candidate fails.

## 2. Turn tools into inspectable contracts

Use one registry for declared capabilities, with separate execution policies for read-only checks and external actions. Start with the three existing reads before introducing third-party tools.

| Tool | Input | Output | What the user should see |
| --- | --- | --- | --- |
| Knowledge search | Question and allowed document IDs | Ranked references and excerpts | Open the exact passage and see earlier uses |
| Build evidence | Allowed repository, attempt and optional job | Status, job and step metadata | Link to the matching GitHub run and identify missing evidence |
| Fielddesk queue | Task and state filters | Counts and eligible request references | Open the queue under the same filter |
| Order status, proposed | Synthetic order reference | Dispatch state, timestamp and expected delivery | Compare the independent order record to the reply |
| External MCP read, proposed | Approved server, tool ID and schema-bound arguments | Typed result, duration and error category | Inspect the client request and response with sensitive fields removed |

Define a stable tool ID, schema revision, permitted roles, maximum response size, timeout and risk classification. Render editable input fields from JSON Schema. Validate before execution and validate returned structure before including the result in a prompt. Distinguish no matches, unavailable, timeout, access denied and malformed output. Persist a span with the tool ID and selected status. Keep sensitive arguments and results out of ordinary telemetry.

## 3. Let an agent choose among approved tools

Extend the existing graph with a small loop. Start with a maximum of three tool steps and a visible call allowance per execution. The assistant receives only the approved descriptions and schemas. The server validates any request against that set. Record the selected operation and observable result. Never rely on or persist hidden reasoning.

```mermaid
flowchart LR
  Inspect --> Choose
  Choose -->|answer ready| Generate
  Choose -->|read| Validate
  Validate -->|allowed| Execute
  Execute --> Record
  Record -->|within limit| Choose
  Record -->|limit reached| Stop
  Validate -->|denied| Stop
  Generate --> Checks
  Checks -->|uncertain| Review
```

Stop repeated identical failed requests. Give the user an explicit choice to continue with partial evidence or review the source. Keep actual writes in a separate, human-approved workflow step. A model-generated tool name cannot expand the grant.

## 4. MCP and memory

For inbound MCP discovery, configure a trusted named server outside the browser. Connect, negotiate capabilities and list tools. Show a diff when the server changes a schema. Require approval before an agent can use a newly discovered operation. Start with a read-only catalog and a controlled local example. Keep server credentials on the backend and never allow a pasted shell command to become a launch configuration.

For memory, add an inspectable context panel to [Agent chat](../frontend/src/dialogue/Chat.tsx). Allow selected turns to be excluded from the next preview. Separate conversation memory from reference documents and user-provided variables. Opening an archived thread must preserve its version and leave the archive intact. Make a derived chat explicit when a user moves to a newer revision.

## Demonstration

Ask which evidence is needed for damaged goods. Inspect the passage requiring a photo and order ID. Change the instruction to require the reporting deadline. Run both variants on the same saved question. Show the passage, typed route, call duration, failures and costs. Save the draft as a candidate, then open Phase 4 with the two version IDs already selected. If Gemini is unavailable, compare saved outputs and demonstrate the tool with local handbook search.
