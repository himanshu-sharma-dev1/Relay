"""Public setup instructions and per-workspace capability states. Never return setting values."""

from django.conf import settings

from apps.investigations.providers import configured, permitted

from .registry import HTTP, READERS, binding

# Metadata is explicit. Never turn arbitrary setting names into a public schema.
SETUP = {
    "hubspot": (
        "Find deals by a dedicated enquiry ID and verify branch and owner.",
        ["RELAY_HUBSPOT_SOURCE", "RELAY_HUBSPOT_TOKEN"],
        [
            "Create deal properties relay_enquiry_id and relay_branch. Keep hubspot_owner_id for ownership.",
            "Give a private app read access to deals. Set the token on the server and map a single source.",
            "Create a known deal, allow the search index to update and probe its enquiry ID.",
        ],
    ),
    "sheets": (
        "Read jobs from a shared Google Sheets tab with a service account.",
        ["RELAY_SHEETS_SOURCE", "RELAY_SHEETS_ID", "RELAY_SHEETS_CREDENTIALS_FILE"],
        [
            "Create a Jobs tab with job_id, enquiry_id, branch and owner in columns A to D.",
            "Share it with the service account as a viewer. Enable the Sheets API.",
            "Mount its JSON credentials read-only for web and worker. Set the file path and spreadsheet ID.",
        ],
    ),
    "airtable": (
        "Follow a form submission into a table of assigned jobs.",
        [
            "RELAY_AIRTABLE_SOURCE",
            "RELAY_AIRTABLE_BASE",
            "RELAY_AIRTABLE_TABLE",
            "RELAY_AIRTABLE_TOKEN",
        ],
        [
            "Create text fields enquiry_id, branch and owner. The Airtable record ID identifies the job.",
            "Restrict a token to read records in the selected base.",
            "Set the base ID beginning with app and the table ID beginning with tbl.",
        ],
    ),
    "github": (
        "Check assignment of labelled issues in one repository.",
        ["RELAY_GITHUB_SOURCE", "RELAY_GITHUB_REPOSITORY", "RELAY_GITHUB_TOKEN"],
        [
            "Create an issue with labels relay:TEST-1 and branch:east. Assign a test owner.",
            "Set the repository as owner/repository. Use a dedicated token with read access to issues.",
            "Probe TEST-1. Both closed and open issues count. Pull requests are excluded.",
        ],
    ),
    "postgres": (
        "Query a source-scoped view in an existing operations database.",
        ["RELAY_POSTGRES_SOURCE", "RELAY_POSTGRES_DSN"],
        [
            "Expose public.relay_jobs with source, job_id, enquiry_id, branch and owner.",
            "Create a dedicated account with SELECT on the view. Restrict rows for this source at the database.",
            "Set the connection string on the server. Use TLS for remote connections.",
        ],
    ),
    "http": (
        "Verify paginated jobs in a private CRM or a custom gateway.",
        ["RELAY_CRM_URLS"],
        [
            "Map the source to a trusted base URL in the server JSON setting.",
            "Implement GET /jobs with enquiry_id and cursor parameters.",
            "Return a fresh as_of timestamp, complete flag, jobs array and optional next_cursor.",
        ],
    ),
    "fielddesk": (
        "Compare each local ticket or invoice with its reviewed draft on disk.",
        [],
        [
            "Create a request in Fielddesk or sync the files from its standalone client.",
            "Inspect a draft and its checks. Return a passing draft to the local client.",
            "Probe a request below or open the inbox for a saved verification history.",
        ],
    ),
    "plugin": (
        "Register a trusted Python reader for an internal system.",
        ["RELAY_CONNECTOR_PLUGINS"],
        [
            "Install your reviewed Python module for both the web process and worker.",
            "Expose a version 1 Connector accepting a ReadRequest. Return a timestamped ReadResult.",
            'Map a source to a module export such as {"form":"examples.local_feed.connector"}. For the example also set RELAY_FEED_PATH.',
        ],
    ),
}


def entry(key, name, group, info, state, action=""):
    text, fields, steps = info
    return {
        "key": key,
        "name": name,
        "category": group,
        "description": text,
        "fields": fields,
        "steps": steps,
        "state": state,
        "action": action,
    }


def catalog(ws, role):
    live = not ws.sandbox and not ws.snapshot_at
    lab = role == "demo" and settings.RELAY_N8N_LAB
    local = bool(
        settings.RELAY_PERSONAL
        and not settings.DEMO
        and live
        and role == "manager"
        and ws.source == settings.RELAY_ACTIONS_SOURCE
    )
    custom = binding(ws.source) if live else None
    allowed = role in ("operator", "reviewer", "manager")
    entries = []
    action = "lab" if lab else ""
    destinations = [(r.key, r.name) for r in (*READERS, HTTP)] + [("plugin", "Python SDK")]
    if custom and custom.key == "fielddesk":
        destinations.insert(0, ("fielddesk", custom.name))
    for key, name in destinations:
        state = "available"
        if custom and custom.key == key:
            name = custom.name
            ready = all(getattr(settings, key_name) for key_name in SETUP[key][1])
            state = "configured" if ready else "incomplete"
            if ready and allowed:
                action = "probe"
        entries.append(
            entry(
                key,
                name,
                "Destination",
                SETUP[key],
                state,
                "probe" if state == "configured" and allowed else "",
            )
        )
    entries.append(
        entry(
            "webhook",
            "Signed webhooks",
            "Source",
            (
                "Capture the original expectation and subsequent workflow attempts.",
                ["RELAY_SOURCE_KEYS"],
                [
                    "Use an enrolled source and a different signing secret for every workspace.",
                    "Sign the Unix time, a dot and the exact request bytes with HMAC-SHA256.",
                    "POST the version 1 envelope to /api/v1/events/<source> with X-Relay-Time and X-Relay-Signature.",
                ],
            ),
            "configured" if live and settings.RELAY_SOURCE_KEYS.get(ws.source) else "available",
        )
    )
    entries.append(
        entry(
            "csv",
            "CSV comparison",
            "Source",
            (
                "Map two exports and investigate a historical snapshot.",
                ["RELAY_LOCAL_IMPORT"],
                [
                    "Enable local imports in a private demo installation.",
                    "Select Compare CSVs. Map the source and destination headers and set the snapshot time.",
                    "Check the preview. Unmapped columns are excluded.",
                ],
            ),
            "enabled" if settings.DEMO and settings.RELAY_LOCAL_IMPORT else "available",
        )
    )
    entries.append(
        entry(
            "n8n",
            "n8n",
            "Workflow",
            (
                "Run a real local workflow against the simulated CRM and check both services.",
                ["RELAY_N8N_BIN"],
                [
                    "Run python3 scripts/lab.py --install in a checkout with Node and uv.",
                    "Check both loopback services here. Use Connections to run a synthetic handoff.",
                    "Inspect the result in your inbox. Missing owners support a sandbox approval and readback.",
                ],
            ),
            "enabled" if lab else "available",
            "lab" if lab else "local" if local else "",
        )
    )
    if local:
        entries.extend(local_tools(ws))
    ai = configured() if permitted(ws) else None
    for key, name, fields in [
        ("gemini", "Gemini", ["RELAY_GEMINI_KEY", "RELAY_GEMINI_MODEL"]),
        (
            "compatible",
            "Chat API",
            ["RELAY_AI_PROVIDER", "RELAY_AI_URL", "RELAY_AI_MODEL", "RELAY_AI_KEY"],
        ),
    ]:
        if local and key == "compatible":
            continue
        state = "available"
        if ai and ai.name == name:
            state = "configured" if ai.key else "incomplete"
        entries.append(
            entry(
                key,
                name,
                "Investigation",
                (
                    "Ask a hosted model for a diagnostic question grounded in case evidence.",
                    fields,
                    [
                        "Use Gemini settings in Agent lab to validate a key for this private profile."
                        if local
                        else "Use python manage.py configure_gemini --save on the server."
                        if key == "gemini"
                        else "Choose compatible as the AI provider and set the hosted chat endpoint, model and API key.",
                        "Set a daily request limit. Enable redacted external calls separately for live workspaces.",
                        "Open an enquiry and choose Investigate. The deterministic checks stay available when the provider is offline.",
                    ],
                ),
                state,
            )
        )
    return {
        "entries": entries,
        "action": action,
        "invalid": bool(custom and custom.key == "error"),
        "cases": list(ws.enquiry_set.order_by("-pk").values("id", "external_id")[:100])
        if action == "probe"
        else [],
    }


def local_tools(ws):
    """Describe installed paths, reporting configuration separately from successful reads."""
    from apps.builds.services import allowed, visible
    from apps.gateway.activity import active_permissions

    permissions = active_permissions(ws)
    calls = permissions["invoke"]
    traces = permissions["ingest"]
    repositories = allowed(ws)
    return [
        entry(
            "actions",
            "GitHub Actions",
            "Source",
            (
                f"Read job and step outcomes. {visible(ws).count()} saved repository watches.",
                ["RELAY_ACTIONS_TOKEN"],
                [
                    "Allowlist a repository with the private launcher’s --repo option.",
                    "Open Build monitor to sync a repository. Choose a run and read its jobs.",
                    "Analyze the saved step outcomes with DevOps Copilot.",
                ],
            ),
            "configured" if repositories and settings.RELAY_ACTIONS_TOKEN else "available",
        ),
        entry(
            "invoke",
            "Agent API",
            "Agent",
            (
                f"Call one published version and read the stored receipt. {calls} active invocation keys.",
                [],
                [
                    "Create an invocation key in Developer hub for a published agent.",
                    "Use the Python or Node.js client with a unique request ID.",
                    "Open Client requests to check the run and later reads.",
                ],
            ),
            "configured" if calls else "available",
        ),
        entry(
            "check",
            "Data checks",
            "Verification",
            (
                f"Compare supplied JSON fields before a write. {permissions['check']} active check keys.",
                [],
                [
                    "Use Connect an app in the workspace and choose Data checks.",
                    "Register your service, save the one-time key and try a booking check.",
                    "Send your reference, output and optional app read. Only a dedicated reader can verify a destination independently.",
                ],
            ),
            "configured" if permissions["check"] else "available",
        ),
        entry(
            "shopify",
            "Shopify",
            "Verification",
            (
                "Check a product draft against price, currency and availability for one variant.",
                [],
                [
                    "Open the recorded storefront or read the public Shopify demo in your private workspace.",
                    "Compare the example listing or paste your own draft.",
                    "Review the differences and recheck a correction. No store data is changed.",
                ],
            ),
            "available",
        ),
        entry(
            "huggingface",
            "Hugging Face",
            "Verification",
            (
                "Check claims against public Hub metadata. No model weights or inference.",
                [],
                [
                    "Open the recorded model card or read a public model ID in your private workspace.",
                    "Check the declared task and any fields outside the source.",
                    "Inspect a correction against the same revision before using it.",
                ],
            ),
            "available",
        ),
        entry(
            "otel",
            "OpenTelemetry",
            "Tracing",
            (
                f"Accept OTLP/HTTP protobuf spans from a local app. {traces} active trace keys.",
                [],
                [
                    "Issue a trace key in Developer hub.",
                    "Use the OpenTelemetry example to send one trace from a separate process.",
                    "Compare the span timing and names under App traces.",
                ],
            ),
            "configured" if traces else "available",
        ),
        entry(
            "langchain",
            "LangChain",
            "Tracing",
            (
                "Send model, tool and retrieval timings through the Python callback.",
                [],
                [
                    "Install the optional LangChain dependencies for the Python client.",
                    "Configure a trace key and attach the callback to a runnable.",
                    "Check the tool or model spans and parent timing in Developer hub.",
                ],
            ),
            "available",
        ),
        entry(
            "mcp",
            "MCP server",
            "Agent",
            (
                "Expose status, invocation and receipt tools to a local stdio client.",
                [],
                [
                    "Install the MCP extra from the Python client.",
                    "Provide an invocation key in the MCP client’s environment.",
                    "Connect to relay-mcp and inspect status before approving a call.",
                ],
            ),
            "available",
        ),
    ]
