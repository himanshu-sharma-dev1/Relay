import { RelayClient } from "../../clients/node/index.mjs";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

export async function processTicket(
  app,
  observer,
  question,
  requestId,
  tags = {},
) {
  const context = { ...tags };
  return observer.trace(
    "Fielddesk · Node.js",
    (span) =>
      span("Support ticket", "chain", async (child) => {
        const text = await child("Normalize question", "tool", () =>
          question.trim().replace(/\s+/g, " "),
        );
        const answer = await child("Invoke published agent", "http", () =>
          app.invoke(text, requestId, tags),
        );
        if (context.correlation_id) context.invocation = answer.invocation;
        await child("Read saved receipt", "check", async () => {
          const receipt = await app.receipt(requestId);
          if (!isDeepStrictEqual(receipt, answer))
            throw new Error("The saved result differed from the response.");
        });
        return answer;
      }),
    undefined,
    context,
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , id, question] = process.argv;
  if (!id || !question || !process.env.RELAY_TRACE_KEY)
    throw new Error("Set both keys, then pass a request ID and a question.");
  const app = new RelayClient(),
    monitor = new RelayClient({ key: process.env.RELAY_TRACE_KEY });
  const [a, b] = await Promise.all([app.status(), monitor.status()]);
  const tags =
    a.application && a.application === b.application
      ? { correlation_id: id, session_id: "fielddesk-node" }
      : {};
  const { result, receipt, error } = await processTicket(
    app,
    monitor,
    question,
    id,
    tags,
  );
  console.log(
    JSON.stringify(
      {
        request: id,
        run: result.run_id,
        passed: result.passed,
        output: result.output,
        receipt_verified: true,
        trace: receipt?.trace_id ?? null,
        trace_error: error,
      },
      null,
      2,
    ),
  );
  if (!result.passed) process.exitCode = 1;
}
