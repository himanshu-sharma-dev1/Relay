# Connector guide

Relay matches one independent enquiry ID against one destination. Use **Plugins** for setup steps and **Connections** for recent evidence. Each source has exactly one destination reader. The demo and historical CSV modes never use live workspace credentials to fetch destination records.

## Confirm a connection

1. Provision the service with a read-only account. Use an enrolled live workspace with a unique source slug such as `form`. See the [runbook](RUNBOOK.md).
2. Set the listed environment variables for the web service and worker. For file credentials, mount the file at the configured path in both containers, read-only. Restart both processes. Never enter a secret in a case, a note, a URL or a Git commit.
3. Create an identifiable test record on the destination side. Run `python manage.py probe form TEST-1` in the same environment. The command expects one distinct job. Use `--expected 0` for a known empty result. It prints safe counts and duration.
4. After signed events arrive, open **Plugins**, select the configured reader, pick a recent enquiry and choose **Probe destination**. The operator sees the count, elapsed time and issue class. A probe logs a connection check. To save a new evidence revision, open the enquiry and recheck it.

Available means code is present. Enabled means a local feature was switched on. Configured means required settings are populated. Only a successful probe demonstrates a connection at a particular point in time. A successful empty probe does not establish that an account can see all expected records. Validate both a positive and negative control.

## Native destinations

| Reader | Environment names | Record contract |
| --- | --- | --- |
| HTTP CRM | `RELAY_CRM_URLS` | JSON object mapping a source slug to a trusted base URL. See the contract below. |
| HubSpot | `RELAY_HUBSPOT_SOURCE`, `RELAY_HUBSPOT_TOKEN` | Deals with `relay_enquiry_id`, `relay_branch` and `hubspot_owner_id`. Read access to deals. Allow for indexing delays. [Search reference](https://developers.hubspot.com/docs/guides/api/crm/search). |
| Google Sheets | `RELAY_SHEETS_SOURCE`, `RELAY_SHEETS_ID`, `RELAY_SHEETS_CREDENTIALS_FILE` | Share with the service account as a viewer. Use a Jobs tab with `job_id,enquiry_id,branch,owner` as the first four headers. Format IDs as text. At most 5,000 data rows with unique job IDs. [Read values](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/get). |
| Airtable | `RELAY_AIRTABLE_SOURCE`, `RELAY_AIRTABLE_TOKEN`, `RELAY_AIRTABLE_BASE`, `RELAY_AIRTABLE_TABLE` | Give a token record read access to one base. Use app and tbl IDs. Text fields `enquiry_id`, `branch`, `owner` map to the record ID. Relay follows offsets and rejects ambiguous results. [Filtering](https://support.airtable.com/docs/airtable-web-api-using-filterbyformula-or-sort-parameters) and [pagination](https://support.airtable.com/docs/getting-started-with-airtables-web-api). |
| GitHub Issues | `RELAY_GITHUB_SOURCE`, `RELAY_GITHUB_REPOSITORY`, `RELAY_GITHUB_TOKEN` | Use owner/repository and a dedicated issues reader. Each issue carries one exact `relay:TEST-1` and one `branch:east` label. The enquiry ID is limited to 44 characters. Issue number identifies the job. The primary assignee supplies the owner. Counts both open and closed issues, excluding pull requests. [List repository issues](https://docs.github.com/en/rest/issues/issues#list-repository-issues). |
| PostgreSQL | `RELAY_POSTGRES_SOURCE`, `RELAY_POSTGRES_DSN` | Provide a restricted read-only account and a view named `public.relay_jobs` with string columns `source, job_id, enquiry_id, branch, owner`. Restrict the view to the intended tenant. The client also filters by source and ID in a read-only transaction with a four-second statement timeout. |

Native readers accept at most 1,000 matching records per read, except the HTTP contract below. HubSpot, GitHub and Airtable stop after ten pages. Excess, invalid or incomplete responses leave the result unknown. A successful API response describes the records visible to the service account. Misconfigured permissions and eventual consistency can hide records, so avoid automatic recreation based on absence.

## HTTP CRM contract

Provide `GET /jobs?enquiry_id=TEST-1&cursor=`. Set `RELAY_CRM_URLS` to a JSON object such as `{"form":"https://crm.example.invalid"}`. Use a gateway on your private network for authentication. The stock HTTP reader has no arbitrary header or credential editor.

```json
{
  "as_of": "2026-12-27T12:00:00Z",
  "complete": true,
  "jobs": [
    {"job_id":"R-1","enquiry_id":"TEST-1","branch":"east","owner":null}
  ],
  "next_cursor": null
}
```

Use a current timezone-aware timestamp for every page. The example time is illustrative. Data older than 60 seconds or more than five seconds ahead of the server is unusable. Continue until the cursor is empty. Provide at most ten pages of 500 records each. Authentication, timeout, rate limit, schema and pagination failures produce unknown evidence.

## Python reader SDK v1

Review [the runnable JSON feed reader](../examples/local_feed.py) or download it in **Plugins → Python SDK**. This is trusted server code with the privileges of the host process. Install reviewed, pinned code through your deployment process. Relay accepts no plugin uploads, shell commands or dotted paths through a workspace API.

```python
from apps.connectors.sdk import Connector, ReadRequest, ReadResult

def read(request: ReadRequest) -> ReadResult:
    # Your module must implement this provider-specific function.
    rows, timestamp, complete = read_from_your_service(
        request.client, request.source, request.key
    )
    return ReadResult(jobs=rows, as_of=timestamp, complete=complete)

connector = Connector(name="Dispatch service", read=read, version=1)
```

- Register the exported object using `RELAY_CONNECTOR_PLUGINS='{"form":"your_package.module.connector"}'`. Install the same package for the web and worker services. Changing a mapping requires a restart.
- Each call gets a fresh HTTP client with a five-second timeout, redirects off and environment proxies disabled. Use fixed trusted destinations and bounded queries. An extension must enforce its own CPU, database and other resource limits. The SDK runs in process.
- Return only the authorized source and exact enquiry ID. Each job must have the four fields above. An owner may be blank or null. Relay checks contract version, timestamps, completeness, field shape, row count and matching IDs. Invalid output and extension exceptions yield unknown results. No arbitrary provider response fields enter case evidence.
- The [local feed example](../examples/local_feed.py) uses `RELAY_CONNECTOR_PLUGINS='{"form":"examples.local_feed.connector"}'` and `RELAY_FEED_PATH` pointing to a dedicated JSON file of at most 2 MB with the same keys as the sample above. Use a fresh, complete, single-source export. The reader has no pagination.

## What has been exercised

The automated suite covers a real PostgreSQL view in a disposable test database, the SDK reading a temporary file, a local HTTP simulator and a real local n8n workflow. The SaaS response tests use simulated transports. A live vendor account still needs its own positive and negative probes before onboarding.
