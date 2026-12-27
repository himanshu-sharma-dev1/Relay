"""Disposable loopback CRM. Only an unassigned synthetic lab job can change."""

import json
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit


class Handler(BaseHTTPRequestHandler):
    jobs = {}
    operations = {}

    def reply(self, code, payload):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode())

    def do_POST(self):
        if self.path not in ("/jobs", "/assign"):
            return self.reply(404, {})
        if (
            self.headers.get("Origin")
            or self.headers.get_content_type() != "application/json"
            or self.headers.get("Host") != "127.0.0.1:8766"
        ):
            return self.reply(403, {})
        try:
            size = int(self.headers["Content-Length"])
            if not 0 < size <= 8192:
                raise ValueError
            data = json.loads(self.rfile.read(size))
            key = data["enquiry_id"]
            if not isinstance(key, str) or not key or len(key) > 80:
                raise ValueError
            if self.path == "/assign":
                return self.assign(key, data)
            job = {
                "job_id": f"job-{key}",
                "enquiry_id": key,
                "branch": data["branch"],
                "owner": data.get("owner", "East desk"),
            }
            return self.reply(200, self.jobs.setdefault(key, job))
        except (ValueError, TypeError, KeyError):
            return self.reply(400, {})

    def assign(self, key, data):
        operation = data["operation"]
        job = self.jobs.get(key)
        if not key.startswith("LAB-") or not job or not isinstance(operation, str) or not operation:
            return self.reply(403, {})
        if operation in self.operations:
            return (
                self.reply(200, job) if self.operations[operation] == data else self.reply(409, {})
            )
        if (
            job["owner"]
            or job["job_id"] != data["job_id"]
            or job["branch"] != data["branch"]
            or data["owner"] != job["branch"].title() + " desk"
        ):
            return self.reply(409, {})
        job["owner"] = data["owner"]
        self.operations[operation] = data
        return self.reply(200, job)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/health":
            return self.reply(200, {"service": "relay-crm-sandbox"})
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
