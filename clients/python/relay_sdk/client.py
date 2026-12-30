"""Send credentials only to the private IPv4 loopback listener."""

import json
import os
from http.client import HTTPConnection
from uuid import uuid4

from .tracing import Trace, observe


class RelayError(Exception):
    def __init__(self, message, status=0):
        self.status = status
        super().__init__(message)


class Client:
    def __init__(self, key=None, *, port=None, timeout=40):
        self._key = key or os.getenv("RELAY_CLIENT_KEY")
        if not self._key:
            raise RelayError("Set RELAY_CLIENT_KEY to a local client key.")
        self.port = int(port or os.getenv("RELAY_PORT", "1654"))
        self.timeout = timeout

    def _post(self, operation, payload):
        conn = HTTPConnection("127.0.0.1", self.port, timeout=self.timeout)
        try:
            conn.request(
                "POST",
                "/api/v1/workflows/intake"
                if operation == "workflow"
                else "/api/v1/sdk/" + operation,
                body=json.dumps(payload).encode(),
                headers={
                    "Authorization": "Bearer " + self._key,
                    "Content-Type": "application/json",
                },
            )
            response = conn.getresponse()
            data = json.loads(response.read())
            if response.status != 200 and not (operation == "workflow" and response.status == 202):
                raise RelayError(data.get("detail", "Relay rejected the request."), response.status)
            return data
        except (OSError, ValueError) as exc:
            raise RelayError(
                "Check the Relay listener and port. Read the receipt before retrying an invocation."
            ) from exc
        finally:
            conn.close()

    def status(self):
        return self._post("status", {})

    def invoke(self, text, *, request_id=None, session_id=None, correlation_id=None, record=None):
        extra = {
            k: v
            for k, v in (("session_id", session_id), ("correlation_id", correlation_id))
            if v is not None
        }
        if record is not None:
            extra["record"] = record
        return self._post(
            "invoke", {"text": text, "request_id": request_id or uuid4().hex, **extra}
        )

    def check(self, reference, output, *, request_id, observed=None, trace=None):
        """Compare supplied facts. Optionally report a separate destination read."""
        body = {"request_id": request_id, "reference": reference, "output": output}
        if observed is not None:
            body["observed"] = observed
        if trace is not None:
            body["trace"] = trace
        return self._post("check", body)

    def check_result(self, request_id):
        return self._post("check", {"request_id": request_id})

    def queue(self, request_id, inputs):
        """Enqueue one request using a webhook token, without executing a step."""
        return self._post("workflow", {"request_id": request_id, "input": inputs})

    def pull(self, request_id):
        return self._post("pull", {"request_id": request_id})

    def verify(self, request_id):
        return self._post("verify", {"request_id": request_id})

    def receipt(self, request_id):
        return self._post("receipt", {"request_id": request_id})

    def submit(self, payload):
        return self._post("traces", payload)

    def trace(self, name, *, trace_id=None, session_id=None, correlation_id=None):
        return Trace(
            self, name, trace_id=trace_id, session_id=session_id, correlation_id=correlation_id
        )

    def observe(self, name=None, *, kind="step"):
        return observe(name, kind=kind, client=self)
