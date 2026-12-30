# Relay app starter

Use this on the machine running Relay. This copy connects to application {{application}} at 127.0.0.1 on port {{port}}. {{profile}}

## Check facts from an existing app

In **Developer hub → Connect app**, choose **Data checks** and select this application. Create a key and set `RELAY_CHECK_KEY` in the server environment. Extract the starter. Run `{{cmd}} check` from the extracted folder. The two fictional seat numbers disagree. You should see `hold` with the field `seat` marked `changed`. Follow the printed link in the paired browser. This path needs no model or trace credentials.

Replace the two objects with your reference and output. Supply a stable request ID without personal details. Relay retains field names and verdicts. Never put customer details in labels or identifiers. Keep the key out of source control.

## Send a trace

1. Extract the archive into its own folder. Keep the included SDK beside the script. Use {{runtime}}. No package installation is needed for the example.
2. Open **Developer hub → Clients** in the paired Relay browser. Choose the same application and issue a trace key. Set `RELAY_TRACE_KEY` in your server or terminal environment. Never put it in a browser bundle or a committed file.
3. Run the following command from the extracted folder.

```sh
{{cmd}} trace
```

Open the printed trace link in your paired browser. The example calculates a synthetic invoice total and records the lookup, math and check. It sends timing metadata only. It does not use an agent. To instrument your project, import the included SDK and replace the calculation with your own functions. Keep labels and IDs free of user data.

## Optional agent invocation

Review your source text, agent instructions and attached documents first. {{provider}} Use only an approved input file. Use a second key for a published text agent, assigned to the same application. Choose the ordinary text response mode and set `RELAY_CLIENT_KEY` in the server environment. The separate reviewed-return examples require their own app-owned record and reader.

```sh
{{cmd}} invoke sample-001 < question.txt
{{cmd}} receipt sample-001
```

Use one stable request ID per input. If a connection fails, read the receipt before considering a retry. The response includes the run ID and check verdict. A matching Relay receipt proves the API returned its saved result. A destination check requires a separate read from the receiving application.

The SDK, example and configuration are local files. The archive contains no credentials. Revoke disposable keys in Developer hub when you are done.
