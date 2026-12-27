"""Disposable loopback-only CRM for the n8n demo. Synthetic records only."""

import json
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit


class Handler(BaseHTTPRequestHandler):
    jobs = {}

    def reply(self, code, payload):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode())

    def do_POST(self):
        if self.path != "/jobs":
            return self.reply(404, {})
        try:
            size = int(self.headers["Content-Length"])
            if not 0 < size <= 8192:
                raise ValueError
            data = json.loads(self.rfile.read(size))
            key = data["enquiry_id"]
            if not isinstance(key, str) or not key:
                raise ValueError
            job = {
                "job_id": f"job-{key}",
                "enquiry_id": key,
                "branch": data["branch"],
                "owner": data.get("owner", "East desk"),
            }
            return self.reply(200, self.jobs.setdefault(key, job))
        except (ValueError, TypeError, KeyError):
            return self.reply(400, {})

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != "/jobs":
            return self.reply(404, {})
        item = self.jobs.get(parse_qs(url.query).get("enquiry_id", [""])[0])
        return self.reply(
            200,
            dict(
                as_of=datetime.now(timezone.utc).isoformat(),
                complete=True,
                jobs=[item] if item else [],
            ),
        )


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 8766), Handler).serve_forever()
