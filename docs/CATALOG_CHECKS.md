# Verify product and model listings

A shopping assistant changes CAD to USD. A model directory adds a context window that its source never supplied. Both drafts look plausible. Use the same check on a public record or on a record from your application.

[Shopify video](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Shopify.mp4) · [Hugging Face video](https://github.com/himanshu-sharma-dev1/Relay/releases/download/v0.4.0/Relay-Hugging-Face.mp4) · [Connect your own app](CONNECT_APP.md) · [Seven examples](demos/README.md)

## Start without keys

1. From an extracted release, run `bash "Relay Examples.command" --rehearse`. The first setup downloads dependencies. In the paired Practice browser open **Guided demos** and choose **Shopify** or **Hugging Face**. The same sources are available from **AI workspace → Connect an app** and **Plugin library**.
2. Open the example. Check the source badge and date. Both examples include a draft with deliberate errors. Those errors were written for the exercise.
3. Select **Compare fields**. The comparison checks each supplied key, its JSON type and its value. A changed, unexpected, missing or mistyped field puts the draft on hold.
4. Select **Replay Gemini proposal** to inspect the recorded response. This runs the current rules against the saved answer. The times, tokens and estimate belong to the original call. Changing the draft disables replay until you reset it.
5. Read the proposed record. **Back to draft** lets you inspect the original. Choose **Use proposal & recheck** or **Use source & recheck** to compare a correction. Neither option publishes anything.
6. Choose **Save report**. It includes the source mode, time, field names, outcomes and any model usage. It excludes the draft, source values, provider text and snapshot token. Keep sensitive data out of field names. This preview has no saved history.

## What it can check

| Service | Public input | Recorded result | Important limit |
| --- | --- | --- | --- |
| [Shopify Storefront API](https://shopify.dev/docs/api/storefront/latest#tokenless-access) | Shop name, product handle and variant number | The first Small / Green sweatpants variant was 35.0 CAD and available. The draft switched to USD and added a discount. [Inspect the capture](demos/evidence/shopify.json). | The [Shopify demo store](https://shopify.dev/docs/storefronts/headless/mock-shop) serves fictional products through a real API. The comparison does not establish checkout prices, discount eligibility, tax or fulfillment. |
| [Hugging Face Hub](https://huggingface.co/docs/huggingface_hub/en/package_reference/hf_api#huggingface_hub.HfApi.model_info) | Public owner/model ID | [BERT at the recorded revision](https://huggingface.co/google-bert/bert-base-uncased/tree/86b5e0934494bd15c9632b12f734a8a67f723594) declared `fill-mask`. The draft said `text-generation` and claimed 128,000 tokens. [Inspect the capture](demos/evidence/huggingface.json). | The requested metadata cannot establish a context window. A missing field is insufficient evidence. No model weights are downloaded, and no Hub model is run. |

The two captures contain only public records, constructed drafts and the response to a hosted correction request. Each proposal passed all five reference fields on 30 December 2026. Two cases cannot establish model accuracy. Public catalogs can change.

## Make a fresh read

Run `bash "Relay Live.command"` in a separate terminal. Use the paired private browser on **127.0.0.1:1654**. Choose the source from **Connect an app**. A screen initially loads its recorded example. Reading the live service requires **Read live**.

- **Shopify** uses the `mock.shop` demo by default. For your own public catalog enter only the store slug, product handle and an ordinal between 1 and 20. The connector queries the selected shop’s tokenless Storefront endpoint. Stores requiring credentials and additional markets or selling plans are outside the example. Verify the variant after every read. Product ordering can change.
- **Hugging Face** accepts an exact public owner/model identifier. The source must include a revision, declared task and access field. Library and single-license metadata appear when present. Click **View Hub revision** to inspect the original. The scope excludes license interpretation, model performance and access to gated weights.
- **Compare fields** uses the local server. The signed source snapshot expires after 30 minutes. A failed live read clears the active comparison. A changed identifier requires another read. Use **Recorded example** to switch back explicitly.
- **Suggest with Gemini** offers one optional hosted call from the private workspace. Configure hosted Gemini in Agent lab first. Review the displayed source and draft, then press **Send to Gemini**. This consumes one request from the local allowance. Never include secrets. The model can propose a listing. Only the local field check determines whether the proposal matches. An unavailable model, a malformed answer or a conflicting proposal leaves the original hold in place.

## Run the same check in a separate process

Create an app with a data check key. For `--trace` also create a trace key on that same app. The example prompts for missing keys privately. You can set `RELAY_CHECK_KEY` and `RELAY_TRACE_KEY` in your backend environment instead. Keep these separate from the Gemini credential.

```sh
# Temporary rehearsal. Use 1655 for saved Practice or 1654 for private Relay.
export RELAY_PORT=11655
.venv/bin/python examples/catalog_check.py shopify --trace
.venv/bin/python examples/catalog_check.py huggingface --trace
```

Both commands use recorded source data and submit two checks to your local Relay. Follow the printed link to see the first hold and the corrected match. Each pair has one linked source trace. Only field verdicts and replay identifiers persist with the checks. No destination write occurs.

For a new read, use the private profile. The CLI runs outside Relay. Passing `--live` makes a public HTTP request from that process. Both examples bypass model inference.

```sh
export RELAY_PORT=1654
.venv/bin/python examples/catalog_check.py shopify --live --product sweatpants --variant 1 --trace
.venv/bin/python examples/catalog_check.py huggingface --live --repo google-bert/bert-base-uncased --trace
```

To check a real structured output, pass a JSON object as `--draft path/to/listing.json`. This sends only that revision and exits with 0 for a match, 2 for a hold or invalid command-line arguments, and 1 on a request or input failure. Require a successful response before continuing. No draft file is sent to Shopify, Hugging Face or Gemini. For arbitrary backends, replace the source adapter with your own API read and pass the two objects to [the check SDK](CONNECT_APP.md).

## Implementation and checks

| Concern | Entry point |
| --- | --- |
| Public hosts, response limits, record selection | [Source readers](../apps/connectors/catalog_sources.py) |
| Local owner check, signed snapshot, explicit model request and replay | [Source operations](../apps/gateway/service_checks.py) |
| Shared field comparison and app history | [Data checks](../apps/gateway/data_checks.py) |
| Browser editor, proposal and report | [Service checks](../frontend/src/developer/ServiceChecks.tsx) and [field comparison](../frontend/src/developer/SourceFacts.tsx) |
| CLI, integration and error contracts | [Example](../examples/catalog_check.py), [browser exercise](../frontend/checks.e2e.mjs), [server tests](../tests/test_service_checks.py) |

Use `.venv/bin/python manage.py test tests.test_service_checks tests.test_data_checks` for offline contracts. The [release exercise](RELEASE.md) also starts temporary local clients, submits two recorded cases from Python, links the checks to their traces and tries a conflicting JSON file. Live network reads and hosted calls remain separate from CI.
