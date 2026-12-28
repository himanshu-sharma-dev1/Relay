# Build · agents, tools, prompts and workflows

[Product direction](RELAY_ONE.md) · [Run a project](PROJECTS.md) · [Observe](OBSERVE.md)

## Agent studio and knowledge base

Open the [private workspace](http://127.0.0.1:1654) with Relay Live.command. In **Knowledge base**, index non-sensitive text or drop a Markdown, CSV, JSON or text file. Local lexical ranking splits the source into overlapping passages with stable references. Search before running. This works without embeddings or a local model.

In **Agent studio**, choose a recipe or start a custom assistant. Add instructions, optional JSON text fields, and read tools for attached sources, recent GitHub result counts or pending Fielddesk counts. Save a version. **Try agent** shows the exact context including optional previous output. Inspect it before invoking Gemini. A custom answer needs a valid reference when documents are attached. Validation checks reference membership. Read the cited text to check meaning.

Save a new version after an edit. Publication pins a local version. Use Versions to republish an earlier version or reopen it as a draft. New versions include the prompt, model, tool list, document selection, output schema, judge model and rubric. Earlier versions without a model use the workspace default. A model outage is recorded on the timeline. To change the model, make an explicit selection and save a new version. Archiving a document removes it from searches and prevents attached agents using it until restored. Already recorded passages remain in local traces. The private API exposes `/api/v1/registry`, `/api/v1/knowledge` and `/api/v1/projects`.

## What runs today

| Surface | What the author controls | Execution boundary |
| --- | --- | --- |
| AI Projects | Project, inspected source, editable instruction and judge toggle | A fixed Gemini generation contract followed by deterministic checks and optional scoring |
| [Agent lab](AGENT_LAB.md) | Question, investigation recipe, case or build, guided or hosted planning | A bounded LangGraph invocation with LangChain Core tools, workspace-scoped reads and evidence links |
| [Flow builder](PLAYBOOKS.md) | Nodes, branch values, local incident actions, versions and rehearsal inputs | A validated acyclic graph. A signed single-case preview is required for writes |
| [Scenario studio](STUDIO.md) | Synthetic source, destination evidence and expected verdict | Deterministic regression evaluation |
| [Plugins](PLUGINS.md) | Provider selection, connection probes and adapter examples | Configured server-side readers and trusted Python extensions |

A project author can revise instructions without editing the server. The application appends a fixed output contract and rejects a missing or unexpected field. Instructions and observed answers stay together in history. This is a first step toward a prompt registry. It does not publish an arbitrary Python agent or execute a pasted n8n graph.

## Proposed authoring model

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

Model Context Protocol support is planned. A registry entry identifies an approved server, transport, tool name, input and output schemas, trust level and credential reference. Use preconfigured endpoints. Newly discovered tools begin disabled. A schema change suspends the affected grant pending review. Enforce response byte limits, timeouts, workspace access and structured error classes. A remote tool description or retrieved document has no authority to extend grants. Avoid arbitrary command execution from the browser.

### Knowledge and memory

Start from the current support policy selector. Its small dictionary makes the retrieval decision testable and its ambiguous fallback visible. Expand through document upload and source synchronization, extraction, versioned chunking, hosted embeddings, PostgreSQL full-text search and pgvector. Retain page and section references. Filter by document access before ranking and again before rendering. Evaluate recall with labeled source IDs. Remove obsolete chunks on supersession and deletion. Keep scratch reasoning out of durable history. Store explicit user preferences separately from short-lived session messages.

### Workflow runtime

Preserve the existing incident graph as a safe subset. Add typed trigger, transform, retrieval, agent, validation, wait, human decision, destination and verification nodes incrementally. Branching must propagate a typed outcome. Parallel branches need explicit join rules. Loop nodes need maximum iterations and an exit condition. Store a checkpoint before crossing a process boundary. Retry reads with bounded backoff. A timed-out write goes to reconciliation. External diagrams remain previews until an operator maps each supported node and credential to a Relay grant.

## Definition of done

A developer can reproduce an execution from versioned inputs, inspect why a tool was allowed, compare revisions on identical evidence and prove a denied action did not execute. The UI shows actionable missing configuration, revoked access, invalid input, empty retrieval, quota exhaustion and timeout states. A task is eligible for publication only after tests exercise both the happy path and a misleading success.
