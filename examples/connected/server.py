"""Local support and CI applications. No Django imports or Relay session cookies."""

import json
import mimetypes
import os
import re
import secrets
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from relay_sdk import RelayError

from .adapter import Adapter
from .store import source

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "frontend" / "dist"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def respond(self, body, status=200, mime="application/json"):
        content = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        )
        self.end_headers()
        self.wfile.write(content)

    def host(self):
        return self.headers.get("Host") in (
            f"127.0.0.1:{self.server.server_port}",
            f"localhost:{self.server.server_port}",
        )

    def do_GET(self):
        if not self.host():
            return self.respond({}, 403)
        path = urlsplit(self.path).path
        if path == "/health":
            return self.respond({"service": "relay-connected-app", "kind": self.server.app.kind})
        match = re.fullmatch(r"/relay/records/([A-Za-z0-9_-]{1,72})", path)
        if match:
            token = os.getenv("RELAY_READ_KEY", "")
            if not token or not secrets.compare_digest(
                self.headers.get("Authorization", ""), "Bearer " + token
            ):
                return self.respond({}, 403)
            try:
                row = self.server.app.store.get(match[1])
                return self.respond({"source": source(row), "receipt": row["receipt"]})
            except ValueError:
                return self.respond({}, 404)
        if path == "/api/state":
            return self.respond(self.server.app.state())
        asset = re.fullmatch(r"/static/assets/([a-zA-Z0-9_.-]+\.(?:js|css|woff2?))", path)
        file = (
            DIST / "assets" / asset[1]
            if asset
            else DIST / "connected.html"
            if path == "/"
            else None
        )
        if file and not file.is_symlink() and file.is_file():
            return self.respond(
                file.read_bytes(), mime=mimetypes.guess_type(file)[0] or "application/octet-stream"
            )
        return self.respond({}, 404)

    def do_POST(self):
        if (
            not self.host()
            or self.path != "/api/action"
            or self.headers.get("Origin") != "http://" + self.headers["Host"]
            or self.headers.get_content_type() != "application/json"
        ):
            return self.respond({}, 403)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if size < 1 or size > 90000:
                raise ValueError
            body = json.loads(self.rfile.read(size))
            if (
                not isinstance(body, dict)
                or body.get("id") is not None
                and not isinstance(body["id"], str)
            ):
                raise ValueError
            return self.respond(self.server.app.action(body))
        except RelayError as e:
            return self.respond({"detail": str(e)}, e.status or 502)
        except (ValueError, TypeError, KeyError, RecursionError) as e:
            return self.respond(
                {
                    "detail": str(e)[:200]
                    if type(e) is ValueError and str(e)
                    else "Use a valid application request."
                },
                400,
            )


def main(kind):
    os.umask(0o077)
    port = {"support": 1661, "devops": 1662}[kind]
    if os.getenv("RELAY_PORT") == "11655":
        port += 10000
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.app = Adapter(
        kind, Path(os.getenv("RELAY_EXAMPLE_HOME", ROOT / ".relay-examples" / "clients"))
    )
    print(f"{kind} ready on localhost:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main(sys.argv[1])
