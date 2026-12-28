# Build · agents, tools, prompts and workflows

[Product direction](RELAY_ONE.md) · [Run a project](PROJECTS.md) · [Observe](OBSERVE.md)

## Agent studio and knowledge base

Open the [private workspace](http://127.0.0.1:1654) with Relay Live.command. In **Knowledge base**, index non-sensitive text or drop a Markdown, CSV, JSON or text file. Local lexical ranking splits the source into overlapping passages with stable references. Search before running. This works without embeddings or a local model.

In **Agent studio**, choose a recipe or start a custom assistant. Add instructions, optional JSON text fields, and read tools for attached sources, recent GitHub result counts or pending Fielddesk counts. Save a version. **Try agent** shows the exact context including optional previous output. Inspect it before invoking Gemini. A custom answer needs a valid reference when documents are attached. Validation checks reference membership. Read the cited text to check meaning.

Save a new version after an edit. Publication pins a local version. Use Versions to republish an earlier version or reopen it as a draft. New versions include the prompt, model, tool list, document selection, output schema, judge model and rubric. Earlier versions without a model use the workspace default. A model outage is recorded on the timeline. To change the model, make an explicit selection and save a new version. Archiving a document removes it from searches and prevents attached agents using it until restored. Already recorded passages remain in local traces. The private API exposes `/api/v1/registry`, `/api/v1/knowledge` and `/api/v1/projects`.

## Compose and compare prompts

In **Compose**, choose **Use variables**. Write a template such as `Give a {{tone}} answer in up to {{sentences}} sentences.` Type a value for each name or choose **Add tone and length**. Each slot accepts text up to 240 characters or a signed integer with up to six digits. Names start with a lowercase letter and may contain lowercase letters, digits or underscores. Use at most eight distinct names. The browser previews the rendered text and the server checks that it matches before saving a version. The final prompt is limited to 1,200 characters.

This is an authoring step. Question text, tool data, prior output and retrieved passages remain separate JSON input. Client requests cannot change the system template. Use **Compare** to highlight word changes and inspect model, sources, judge, tools, variables and output fields. Swap the baseline and candidate if necessary. **Test these versions** opens the same pair in [Experiments](EVALUATE.md).

## Chat with a version

Choose **Chat with v…** on a saved custom assistant, or open **Agent chat** and select a version. A conversation stays pinned to its initial revision. Review the context, then choose **Send to Gemini**. A message becomes a project run with a separate trace, reference list and checks. A changed source, message or conversation invalidates the preview.

Choose current input only or up to four earlier exchanges. The default is three. Only previous answers with passing checks are eligible. Each previous question and answer contributes up to 1,400 characters. The thread view and its JSON export cover the latest 60 exchanges. The sidebar lists the latest 100 threads across active and archived states. Archive hides a conversation from the active list and keeps its data. Restore it to continue. **Make test case** creates a standalone case. Write your own expected result and include any context the case needs.

## Compose an agent pipeline

1. Save at least two suitable revisions. **Pipelines → New pipeline** accepts two to five steps. Start with a custom assistant, support task or invoice. Later steps use custom assistants.
2. Optionally set an output field and exact value to continue. A reviewer agent might return `verdict` equal to `ALLOW`. Select a manual checkpoint wherever a person must inspect the answer. Save the pipeline. A copy can change its versions without changing earlier runs.
3. Inspect the input, read context and maximum call count. Each step receives the original text. Subsequent agents also receive the previous checked output in `prior_output`. The previous answer is untrusted data.
4. An invalid output blocks the chain. An unmet condition ends the path. At a review, approve or reject the exact saved step. From history, choose the next step or continue the remaining path. The stored version prevents a second tab from advancing the same step twice. Changed source evidence requires a fresh run.
5. Open **Original input and decision log**, inspect each step and export the result. Pipeline completion is local. A model verdict cannot issue a customer reply, payment or approval.

The private routes are `/api/v1/dialogues` and `/api/v1/pipelines`. Use [Developer hub](DEVELOPER.md) to expose a single published text agent to a trusted application. An invocation key cannot start a pipeline or approve a step.

## What runs today

| Surface | What the author controls | Execution boundary |
| --- | --- | --- |
| AI Projects | Project, inspected source, editable instruction and judge toggle | A fixed Gemini generation contract followed by deterministic checks and optional scoring |
| [Agent lab](AGENT_LAB.md) | Question, investigation recipe, case or build, guided or hosted planning | A bounded LangGraph invocation with LangChain Core tools, workspace-scoped reads and evidence links |
| [Flow builder](PLAYBOOKS.md) | Nodes, branch values, local incident actions, versions and rehearsal inputs | A validated acyclic graph. A signed single-case preview is required for writes |
| [Scenario studio](STUDIO.md) | Synthetic source, destination evidence and expected verdict | Deterministic regression evaluation |
| [Plugins](PLUGINS.md) | Provider selection, connection probes and adapter examples | Configured server-side readers and trusted Python extensions |

A project author can revise instructions without editing the server. The application appends a fixed output contract and rejects a missing or unexpected field. Instructions and observed answers stay together in history. A saved agent version pins the instructions. Running an arbitrary Python process or a pasted n8n graph requires a separately managed runtime.

## Future authoring extensions

Keep authoring separate from execution. An editable draft may be incomplete. Publishing validates every dependency and creates an immutable revision. Existing runs continue to reference their original revision.

| Record | Essential fields | Constraint |
| --- | --- | --- |
| AgentRevision | workspace, name, version, prompt revision, model profile, tool grants, max stages, input and output schema | Resolve dependencies at publish time |
| PromptRevision | template, typed variables, examples, author, change note, parent | Reject missing or unknown variables before inference |
| ToolGrant | connector, operation, input schema, read or effect scope, approval policy, timeout | Bind to the runtime principal on every invocation |
| KnowledgeRevision | document IDs, chunk digests, embedding model, ACL snapshot, index version | Preserve source locators and recheck current access |
| WorkflowRevision | node IDs, output ports, typed bindings, retry policy, branch rules | Every execution path ends or reaches an explicit bounded wait |
| Deployment | pinned revision, environment, budget, release approver, rollback revision | Rollback changes future invocations only |

### Agent Studio

1. Pick a task schema and define what success means. The support agent must return a route, citation and draft. The reviewer owns release.
2. Select an allowed model profile and declare limits on duration, model calls, tool calls, tokens and estimated cost. Reject an unavailable model before queueing a job.
3. Attach read tools first. Explicitly grant any proposed actions. Keep the effect executor outside model control. A supervisor may delegate to another role only within its own grants and remaining budget.
4. Run in a scratch workspace. Inspect the normalized payload, tool calls, policy decisions and completion state. Freeze the successful configuration as a test case.
5. Publish after the [evaluation gate](EVALUATE.md). Expose one versioned invocation endpoint for the SDK, workflow node and interactive console. Roll back by selecting the previous revision.

### Prompt workbench

Provide typed inputs, variable previews, redaction, side-by-side output, per-stage timings and a structured diff of model settings. Separate system instructions from retrieved content. Persist a revision identifier with every run. Store a change note and an explicit release objective. Make comparison controls reject different input digests unless an operator selects a dataset comparison.

### MCP and tool registry

Relay currently exposes three scoped tools over [MCP stdio](DEVELOPER.md). A future inbound registry for third-party servers would identify an approved server, transport, tool name, input and output schemas, trust level and credential reference. Use preconfigured endpoints. Newly discovered tools begin disabled. A schema change suspends the affected grant pending review. Enforce response byte limits, timeouts, workspace access and structured error classes. A remote tool description or retrieved document has no authority to extend grants. Avoid arbitrary command execution from the browser.

### Knowledge and memory

Open a reference from chat or a saved run to inspect the matching passage in **Knowledge base**. The document view matches the ID, title and saved passage text against the latest 100 visible runs by the same operator. It counts each run once, even when the model received several passages. Citation matching is independent of the other checks. Archiving a document prevents new retrieval while preserving past evidence. The history uses saved snapshots and never repeats a search or calls Gemini.

The built-in support policy selector uses a small dictionary. Custom agents can search uploaded documents and include checked chat history. Possible extensions include source synchronization, hosted embeddings, PostgreSQL full-text search and pgvector. Retain page and section references. Filter by document access before ranking and again before rendering. Evaluate recall with labeled source IDs. Remove obsolete chunks on supersession and deletion. Keep scratch reasoning out of durable history. Store explicit user preferences separately from short-lived session messages.

### Workflow runtime

Preserve the existing incident graph as a safe subset. Add typed trigger, transform, retrieval, agent, validation, wait, human decision, destination and verification nodes incrementally. Branching must propagate a typed outcome. Parallel branches need explicit join rules. Loop nodes need maximum iterations and an exit condition. Store a checkpoint before crossing a process boundary. Retry reads with bounded backoff. A timed-out write goes to reconciliation. External diagrams remain previews until an operator maps each supported node and credential to a Relay grant.

## Longer-term acceptance criteria

A developer can reproduce an execution from versioned inputs, inspect why a tool was allowed, compare revisions on identical evidence and prove a denied action did not execute. The UI shows actionable missing configuration, revoked access, invalid input, empty retrieval, quota exhaustion and timeout states. A task is eligible for publication only after tests exercise both the happy path and a misleading success.
