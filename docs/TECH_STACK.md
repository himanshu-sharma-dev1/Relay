# Technology decisions

> This document describes the original automation foundation. See [Relay One](RELAY_ONE.md) for the current AI engineering direction and [AI Projects](PROJECTS.md) for runnable examples.

> Design reference. See the [release notes](RELEASE.md) for implemented behavior and the [runbook](RUNBOOK.md) for commands.

[Home](../README.md) · [Architecture](ARCHITECTURE.md) · [Console](OPERATOR_CONSOLE.md)

**Proposed baseline.** Favor tools that reduce the number of components one engineer must operate. Pin maintained patch releases and commit lockfiles when each runtime is introduced.

## 1. Django or FastAPI?

Choose **Django 5.2 LTS with Django REST Framework**. The core work is relational data, authenticated case review, permissions, migrations and auditable writes. Django supplies the ORM, migrations, sessions, CSRF protection and internal admin in one project. DRF serializers validate external requests and shape evidence responses. Domain services enforce access and transitions even when invoked outside HTTP.

FastAPI is a reasonable alternative for a small standalone inference or streaming service. It adds a second runtime, authentication boundary and deployment if introduced beside Django. Revisit only after profiling shows a separately scaled workload with different latency or concurrency needs. First move slow provider calls off the request path.

Use Python 3.12 initially. Check the [Django maintenance schedule](https://www.djangoproject.com/download/) and supported dependency matrix when locking versions. Schedule an upgrade before LTS support ends.

## 2. Is React necessary?

No. A server-rendered inbox with filters, detail pages and forms works well with Django templates, CSS and a small JavaScript module. Use that approach for internal configuration through Django Admin.

For the interactive operator console, choose **React with TypeScript and Vite**. The selected enquiry controls a timeline, evidence comparison, agent report, approval state and recovery preview. Updating them together and ignoring stale requests is substantial UI behavior. TypeScript makes the distinction between missing, unknown and pending visible in the client contract.

- Mount the console under one same-origin route. Django owns sessions, CSRF and permissions. Use the Vite development proxy locally and versioned static assets in deployment.
- Use semantic HTML, CSS variables, CSS modules and native controls first. Add an accessible component primitive only for complex focus or keyboard behavior. Avoid a custom component library.
- Begin with URL filters, local state and a small fetch layer. Add TanStack Query if repeated caching and invalidation code becomes hard to maintain. No global store initially.
- Start with polling while visible, plus refresh after an action. Consider server-sent events only if polling misses the agreed freshness target. Avoid bidirectional sockets for a read-mostly console.
- Use an ordered list or simple SVG for the first workflow. Adopt React Flow when users need to pan, inspect and navigate graphs of varying shapes.

If week 4 slips, deliver a server-rendered list and detail view first. Preserve the same JSON contract. React can be [added to part of an existing page](https://react.dev/learn/add-react-to-an-existing-project) without rewriting Django.

## 3. Runtime choices

| Concern | Initial choice | Reason and trigger for change |
| --- | --- | --- |
| Database | PostgreSQL with Django ORM | Constraints, transactional updates, scoped queries and indexed event history. Partition only after measuring growth |
| Background work | Celery worker and one Celery Beat scheduler | Separate network reads, retries and reconciliation from HTTP. Use a periodic database scan for overdue work |
| Broker | Redis in development | Small Compose footprint. PostgreSQL owns durable work status. Evaluate RabbitMQ when delivery routing and isolation need it |
| AI | Typed Python tools, validated output and one provider adapter | A bounded investigation can start as a fixed sequence. Adopt LangGraph if branching, checkpointing and human resume justify it |
| AI tracing | Structured local traces first, optional redacted Langfuse export | Preserve offline tests and avoid sending customer records by default |
| Automation | One n8n workflow plus HTTP fixtures | Show a real integration and an offline path. Make and Zapier use the same adapter contract later |
| Hosting | Docker Compose, Gunicorn and a same-origin reverse proxy | One host is sufficient for a demonstration. ASGI becomes relevant for sustained streaming |
| Observability | Correlation IDs, structured logs, health probes and counters | Add OpenTelemetry, Prometheus and Grafana when diagnosing cross-process delays |
| CI | GitHub Actions, Python tests and frontend checks as code lands | Fail on broken contracts, permission leaks or unsafe recovery before deployment |

## 4. What stays out initially

Temporal overlaps with the first Celery-backed state machine. Revisit if long-running workflows need durable branching, compensation and version migration beyond a small number of transitions. Kafka, Kubernetes, Helm, Terraform, a vector database and a dedicated model server each require a measured operational need. The initial evidence is structured and can be queried directly.

## 5. Dependency and deployment policy

Use one Python dependency manifest and lockfile, and one frontend package manifest and lockfile. Separate development and production settings. Validate configuration at startup. Local fixtures use fake adapters. Production-capable writes must require a separate explicit setting and scoped credentials. Do not put server credentials into the frontend bundle.

Before a deployment, run migrations against an empty database and a previous schema, run contract tests, verify static assets, confirm that one scheduler is active and exercise rollback. Consult [Django transactions](https://docs.djangoproject.com/en/5.2/topics/db/transactions/) and [Celery task semantics](https://docs.celeryq.dev/en/stable/userguide/tasks.html) before implementing retry behavior.
