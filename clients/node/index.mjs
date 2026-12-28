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
          path: "/api/v1/sdk/" + operation,
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(body),
            Authorization: "Bearer " + this.#key,
          },
          signal: AbortSignal.timeout(this.#timeout),
        },
        (res) => {
          res.on("error", failure);
          if (res.statusCode !== 200) {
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
  async invoke(text, requestId) {
    return this.#post("invoke", { text, request_id: id(requestId) });
  }
  async receipt(requestId) {
    return this.#post("receipt", { request_id: id(requestId) });
  }
  submit(payload) {
    return this.#post("traces", payload);
  }
  async trace(name, execute, traceId = randomUUID()) {
    const trace_id = id(traceId);
    const start = performance.now(),
      spans = [];
    const span =
      (parent) =>
      async (name, kind, task, usage = {}) => {
        const at = performance.now();
        const item = { name, kind, parent, start: at - start, failed: false };
        if (kind === "model") {
          const { model, input, output } = usage;
          Object.assign(item, { model, input, output });
        }
        const position = spans.push(item) - 1;
        try {
          return await task(span(position));
        } catch (error) {
          item.failed = true;
          throw error;
        } finally {
          item.ms = performance.now() - at;
        }
      };
    const send = (failed) =>
      this.submit({
        name,
        trace_id,
        failed,
        spans,
        ms: performance.now() - start,
      });
    let result;
    try {
      result = await execute(span(null));
    } catch (error) {
      if (spans.length) await send(true).catch(() => {});
      throw error;
    }
    if (!spans.length) throw new RelayError("Record at least one span.");
    return { result, receipt: await send(false) };
  }
}
