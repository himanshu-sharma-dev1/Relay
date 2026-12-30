import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { request } from "node:http";
import { performance } from "node:perf_hooks";

export class RelayError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "RelayError";
    this.status = status;
  }
}
function id(value) {
  if (typeof value !== "string" || !/^[\w.:-]{1,96}$/.test(value))
    throw new RelayError("Supply a stable request or trace ID.");
  return value;
}
export class RelayClient {
  #active = new AsyncLocalStorage();
  #key;
  #port;
  #timeout;
  constructor({
    key = process.env.RELAY_CLIENT_KEY,
    port = process.env.RELAY_PORT || 1654,
    timeoutMs = 45000,
  } = {}) {
    if (!key || typeof key !== "string" || /\s/.test(key))
      throw new RelayError("Set RELAY_CLIENT_KEY to a local client key.");
    if (
      !Number.isInteger(Number(port)) ||
      Number(port) < 1 ||
      Number(port) > 65535
    )
      throw new RelayError("Choose a local port.");
    this.#key = key;
    this.#port = Number(port);
    this.#timeout = timeoutMs;
  }
  #post(operation, payload) {
    return new Promise((resolve, reject) => {
      const body = JSON.stringify(payload);
      const failure = () =>
        reject(
          new RelayError(
            "Relay did not return a receipt. Check the same request ID before retrying.",
          ),
        );
      const req = request(
        {
          hostname: "127.0.0.1",
          port: this.#port,
          method: "POST",
          path:
            operation === "workflow"
              ? "/api/v1/workflows/intake"
              : "/api/v1/sdk/" + operation,
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(body),
            Authorization: "Bearer " + this.#key,
          },
          signal: AbortSignal.timeout(this.#timeout),
        },
        (res) => {
          res.on("error", failure);
          if (
            res.statusCode !== 200 &&
            !(operation === "workflow" && res.statusCode === 202)
          ) {
            res.resume();
            reject(
              new RelayError(
                "Relay rejected the request (HTTP " + res.statusCode + ").",
                res.statusCode,
              ),
            );
            return;
          }
          let reply = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => (reply += chunk));
          res.on("end", () => {
            try {
              resolve(JSON.parse(reply));
            } catch {
              failure();
            }
          });
        },
      );
      req.on("error", failure);
      req.end(body);
    });
  }
  status() {
    return this.#post("status", {});
  }
  async invoke(text, requestId, { session_id, correlation_id, record } = {}) {
    return this.#post("invoke", {
      text,
      request_id: id(requestId),
      record,
      session_id,
      correlation_id,
    });
  }
  check(reference, output, requestId, { observed, trace } = {}) {
    return this.#post("check", {
      request_id: id(requestId),
      reference,
      output,
      observed,
      trace,
    });
  }
  checkResult(requestId) {
    return this.#post("check", { request_id: id(requestId) });
  }
  queue(requestId, input) {
    return this.#post("workflow", { request_id: id(requestId), input });
  }
  pull(requestId) {
    return this.#post("pull", { request_id: id(requestId) });
  }
  verify(requestId) {
    return this.#post("verify", { request_id: id(requestId) });
  }
  async receipt(requestId) {
    return this.#post("receipt", { request_id: id(requestId) });
  }
  submit(payload) {
    return this.#post("traces", payload);
  }
  observe(name, kind, task, attributes = {}) {
    const active = this.#active.getStore();
    return active
      ? active(name, kind, task, attributes)
      : this.trace(name, (span) => span(name, kind, task, attributes)).then(
          (r) => r.result,
        );
  }
  middleware(prefixes) {
    return (req, res, next) => {
      const path = (req.url ?? "").split("?")[0];
      if (
        !prefixes.some(
          (p) =>
            p && (path === p || path.startsWith(p.replace(/\/$/, "") + "/")),
        ) ||
        /\/(healthz?|auth|login|logout|tokens?|credentials|password|oauth|admin|sdk)(\/|$)/i.test(
          path,
        )
      )
        return next();
      return this.trace("Node request", (span) =>
        span(
          "Handle request",
          "http",
          () =>
            new Promise((resolve, reject) => {
              const done = () => resolve();
              res.once("finish", done);
              res.once("close", () =>
                res.writableFinished ? done() : reject(new Error("Closed")),
              );
              next();
            }),
          {
            get status() {
              return res.statusCode;
            },
          },
        ),
      ).catch(() => {});
    };
  }
  async trace(name, execute, traceId = randomUUID(), context = {}) {
    const trace_id = id(traceId);
    const start = performance.now(),
      spans = [];
    const span =
      (parent) =>
      async (name, kind, task, usage = {}) => {
        const at = performance.now();
        const item = { name, kind, parent, start: at - start, failed: false };
        if (kind === "model") {
          const { model, input, output, reasoning, cached, first_token_ms } =
            usage;
          Object.assign(item, {
            model,
            input,
            output,
            reasoning,
            cached,
            first_token_ms,
          });
        }
        const position = spans.push(item) - 1;
        try {
          const child = span(position);
          return await this.#active.run(child, () => task(child));
        } catch (error) {
          item.failed = true;
          if (error?.name === "AbortError") item.error = "cancelled";
          if (error?.name === "TimeoutError") item.error = "timeout";
          throw error;
        } finally {
          if (kind === "http" && Number.isInteger(usage.status))
            item.status = usage.status;
          if (usage.attempt) item.attempt = usage.attempt;
          if (usage.node) item.node = usage.node;
          item.ms = performance.now() - at;
        }
      };
    const send = (failed) =>
      this.submit({
        name,
        trace_id,
        session_id: context.session_id,
        correlation_id: context.correlation_id,
        invocation: context.invocation,
        failed,
        spans,
        ms: performance.now() - start,
      });
    let result;
    try {
      const root = span(null);
      result = await this.#active.run(root, () => execute(root));
    } catch (error) {
      if (spans.length) await send(true).catch(() => {});
      throw error;
    }
    if (!spans.length)
      spans.push({
        name,
        kind: "chain",
        start: 0,
        ms: performance.now() - start,
      });
    try {
      return { result, receipt: await send(false) };
    } catch {
      return { result, receipt: null, error: "Trace export failed" };
    }
  }
}
