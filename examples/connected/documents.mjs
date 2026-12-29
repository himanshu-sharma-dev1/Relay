import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { timingSafeEqual } from "node:crypto";
import { ledger, source, explain } from "./invoices.mjs";
process.umask(0o077);
const root = new URL("../../", import.meta.url);
const files = new URL("frontend/dist/", root);
const app = ledger(
  process.env.RELAY_EXAMPLE_HOME ||
    fileURLToPath(new URL(".relay-examples/clients/", root)),
);
const mime = {
  html: "text/html; charset=utf-8",
  css: "text/css",
  js: "text/javascript",
  woff2: "font/woff2",
  woff: "font/woff",
};
const port = process.env.RELAY_PORT === "11655" ? 11663 : 1663;
const server = createServer(async (req, res) => {
  const send = (code, body = {}, type = "application/json") => {
    res.writeHead(code, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    });
    res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  if (!["127.0.0.1:" + port, "localhost:" + port].includes(req.headers.host))
    return send(403);
  const path = req.url.split("?")[0];
  if (req.method === "GET") {
    if (path === "/health")
      return send(200, { service: "relay-connected-app", kind: "invoice" });
    if (path === "/api/state") return send(200, app.state());
    const key = path.match(/^\/relay\/records\/([A-Za-z0-9_-]{1,72})$/);
    if (key) {
      const token = Buffer.from("Bearer " + process.env.RELAY_READ_KEY),
        given = Buffer.from(req.headers.authorization || "");
      if (
        !process.env.RELAY_READ_KEY ||
        given.length !== token.length ||
        !timingSafeEqual(token, given)
      )
        return send(403);
      try {
        const item = app.get(key[1]);
        return send(200, { source: source(item), receipt: item.receipt });
      } catch {
        return send(404);
      }
    }
    const asset = path.match(
      /^\/static\/assets\/([a-zA-Z0-9_.-]+\.(js|css|woff2?))$/,
    );
    if (path === "/" || asset) {
      try {
        return send(
          200,
          await readFile(
            new URL(asset ? "assets/" + asset[1] : "connected.html", files),
          ),
          mime[asset ? asset[2] : "html"],
        );
      } catch {
        return send(404);
      }
    }
    return send(404);
  }
  if (
    path !== "/api/action" ||
    req.method !== "POST" ||
    req.headers.origin !== "http://" + req.headers.host ||
    req.headers["content-type"]?.split(";")[0] !== "application/json"
  )
    return send(403);
  try {
    let chunks = [],
      size = 0;
    for await (const part of req) {
      size += part.length;
      if (size > 90000) return send(413);
      chunks.push(part);
    }
    return send(
      200,
      await app.action(JSON.parse(Buffer.concat(chunks).toString())),
    );
  } catch (e) {
    return send(400, { detail: explain(e) });
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log("Invoice ledger ready on localhost:" + port),
);
