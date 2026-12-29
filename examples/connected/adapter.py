"""Python backend used by the support and build apps. Only the SDK talks to Relay."""

import os
from copy import deepcopy
from time import monotonic

from relay_sdk import Client, RelayError

from .fixtures import TICKETS, builds, imported
from .store import Store, accept, change, mark, request_id


def logtrace(trace_client, item, elapsed):
    r = item["result"]
    return trace_client.submit(
        {
            "trace_id": "client-" + r["request_id"],
            "name": "Support request" if not item["meta"] else "Build diagnosis",
            "invocation": r["invocation"],
            "correlation_id": r["correlation_id"],
            "session_id": r["session_id"],
            "ms": elapsed,
            "failed": not r["passed"],
            "spans": [
                {"name": "Request processing", "kind": "chain", "ms": elapsed},
                {
                    "name": "Relay invocation",
                    "kind": "http",
                    "ms": elapsed,
                    "status": 200,
                    "parent": 0,
                },
                {
                    "name": "Validate draft",
                    "kind": "check",
                    "failed": not r["passed"],
                    "start": elapsed,
                    "ms": 0,
                    "parent": 0,
                },
            ],
        }
    )


def routing_check(item, monitor):
    # Ordinary client startup and other applications do not load the graph runtime.
    from relay_sdk.langchain import RelayCallback

    from . import routing

    if not monitor:
        return {**routing.run(item["text"]), "status": "disabled"}
    with monitor.trace(
        "LangGraph · support routing",
        session_id=item["id"],
        correlation_id=request_id("support", item),
    ) as trace:
        if item["result"]:
            trace.link(item["result"])
        outcome = routing.run(item["text"], RelayCallback(trace))
    return {
        **outcome,
        "trace": trace.receipt,
        "status": "reported" if trace.receipt else "unavailable",
    }


class Adapter:
    def __init__(self, kind, folder):
        self.kind = kind
        self.store = Store(folder / (kind + ".sqlite3"))
        self.client = Client() if os.getenv("RELAY_CLIENT_KEY") else None
        self.telemetry = (
            Client(os.environ["RELAY_TRACE_KEY"]) if os.getenv("RELAY_TRACE_KEY") else None
        )
        if kind == "support":
            for key, title, text in reversed(TICKETS):
                self.store.add(title, text, key=key)
        else:
            for key, title, text, meta in reversed(builds()):
                self.store.add(title, text, meta, key)

    def state(self):
        return {
            "kind": self.kind,
            "items": self.store.items(),
            "connected": bool(self.client),
            "port": int(os.getenv("RELAY_PORT", "1654")),
            "recorded": os.getenv("RELAY_RECORDED") == "1",
            "sdk": "Python",
            "public_repo": os.getenv("RELAY_PUBLIC_REPO", "") if self.kind == "devops" else "",
        }

    def action(self, data):
        op = data.get("op")
        if op == "create" and self.kind == "support":
            text = data.get("text")
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 6000 or "\x00" in text:
                raise ValueError("Use a request up to 6,000 characters.")
            return self.store.add(text.strip()[:62], text)
        if op == "import" and self.kind == "devops":
            key, title, text, meta = imported(data.get("build"))
            self.store.add(title, text, meta, key)
            return self.store.get(key)
        if op == "sync" and self.kind == "devops":
            from .public_builds import snapshots

            for key, title, text, meta in snapshots():
                self.store.add(title, text, meta, key)
            return self.store.get(key)
        previous = self.store.get(data.get("id"))
        item = deepcopy(previous)
        if data.get("version") != item["version"]:
            raise ValueError("The source changed. Refresh this record.")
        if op == "save" and self.kind == "support":
            change(item, data.get("text"))
            self.store.update(previous, item)
            return item
        if op == "route" and self.kind == "support":
            item["routing"] = routing_check(item, self.telemetry)
            mark(item, "Ran routing graph · " + item["routing"]["team"])
            self.store.update(previous, item)
            return item
        if not self.client:
            raise ValueError("Connect a server key to run or collect a draft.")
        client = self.client
        key = request_id(self.kind, item)
        if op in ("generate", "recover"):
            start = monotonic()
            if op == "recover":
                result = client.receipt(key)
            else:
                result = client.invoke(
                    item["text"],
                    request_id=key,
                    correlation_id=key,
                    session_id=item["id"],
                    record={"id": item["id"], "version": item["version"]},
                )
            if result.get("delivery", {}).get("source_id") != item["id"]:
                raise ValueError("This key is not configured for this app.")
            elapsed = round((monotonic() - start) * 1000, 2)
            item["result"] = result
            item.setdefault("elapsed", elapsed)
            mark(
                item,
                ("Draft ready for review" if result["passed"] else "Held by checks")
                if op == "generate"
                else "Read the existing invocation receipt",
            )
            if self.telemetry and not item["trace"]:
                try:
                    item["trace"] = logtrace(self.telemetry, item, item["elapsed"])
                except RelayError:
                    mark(item, "Trace unavailable. Read the receipt again to retry telemetry.")
        elif op in ("collect", "verify") and item["result"]:
            if op == "collect" and not item["receipt"]:
                decision = client.pull(key)
                if not decision.get("receipt"):
                    item["result"]["delivery"] = {
                        k: v for k, v in decision.items() if k != "receipt"
                    }
                    mark(item, "No return available · " + decision["state"])
                    self.store.update(previous, item)
                    return item
                accept(self.kind, item, decision)
                self.store.update(previous, item)
                previous = deepcopy(item)
            # The app has committed its result. Relay now performs its own HTTP read.
            status = client.verify(key)
            item["result"]["delivery"] = {k: v for k, v in status.items() if k != "receipt"}
            mark(item, "Destination check · " + status["state"])
        else:
            raise ValueError("Choose an available action.")
        self.store.update(previous, item)
        return item
