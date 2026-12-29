"""Nested timers. Arguments, results, exceptions and headers stay in the client."""

import asyncio
from contextlib import contextmanager
from contextvars import ContextVar
from copy import deepcopy
from functools import wraps
from inspect import iscoroutinefunction
from time import monotonic
from uuid import uuid4

_active = ContextVar("relay_active_trace", default=None)
_parent = ContextVar("relay_parent", default=None)


class Trace:
    def __init__(self, client, name, *, trace_id=None, session_id=None, correlation_id=None):
        self.links = {
            k: v
            for k, v in (("session_id", session_id), ("correlation_id", correlation_id))
            if v is not None
        }
        self.error = None
        self._payload = None
        self.name = name
        self.client = client
        self.trace_id = trace_id or uuid4().hex
        self.spans = []
        self.receipt = None
        self.failed = False
        self.started = monotonic()

    def elapsed(self):
        return round((monotonic() - self.started) * 1000, 3)

    def __enter__(self):
        self.started = monotonic()
        self._trace_token = _active.set(self)
        self._parent_token = _parent.set(None)
        return self

    def _finish(self, exc_type):
        _active.reset(self._trace_token)
        _parent.reset(self._parent_token)
        self.failed = exc_type is not None
        if not self.spans:
            self.spans.append(
                {
                    "name": self.name,
                    "kind": "chain",
                    "start": 0,
                    "ms": self.elapsed(),
                    "failed": self.failed,
                }
            )

    def _export(self):
        try:
            self.send()
        except Exception as exc:
            self.error = type(exc).__name__

    def __exit__(self, exc_type, *_):
        self._finish(exc_type)
        self._export()

    async def __aenter__(self):
        return self.__enter__()

    async def __aexit__(self, exc_type, *_):
        self._finish(exc_type)
        await asyncio.to_thread(self._export)

    def link(self, receipt):
        if receipt.get("invocation") and receipt.get("correlation_id"):
            self.links.update(
                invocation=receipt["invocation"], correlation_id=receipt["correlation_id"]
            )
            if receipt.get("session_id"):
                self.links["session_id"] = receipt["session_id"]

    @contextmanager
    def span(self, name, kind="step", *, model=None):
        entry = {
            "name": name,
            "start": self.elapsed(),
            "kind": kind,
            "parent": _parent.get() if _active.get() is self else None,
        }
        if model:
            entry["model"] = model
        token = _parent.set(len(self.spans))
        self.spans.append(entry)
        try:
            yield entry
        except BaseException as exc:
            if isinstance(exc, asyncio.CancelledError):
                entry["error"] = "cancelled"
            elif isinstance(exc, TimeoutError):
                entry["error"] = "timeout"
            elif isinstance(exc, ConnectionError):
                entry["error"] = "transport"
            entry["failed"] = True
            raise
        finally:
            entry["ms"] = round(self.elapsed() - entry["start"], 3)
            _parent.reset(token)

    def send(self):
        if self.receipt is None:
            if self._payload is None:
                self._payload = {
                    **self.links,
                    "trace_id": self.trace_id,
                    "name": self.name,
                    "failed": self.failed,
                    "ms": self.elapsed(),
                    "spans": deepcopy(self.spans),
                }
            self.receipt = self.client.submit(self._payload)
            self.error = None
        return self.receipt


def observe(name=None, *, kind="step", client=None):
    def decorate(fn):
        label = name or fn.__name__

        @contextmanager
        def timer():
            trace = _active.get()
            if trace is not None:
                with trace.span(label, kind):
                    yield
            elif client is not None:
                with client.trace(label) as root, root.span(label, kind):
                    yield
            else:
                yield

        @wraps(fn)
        def invoke(*args, **kwargs):
            with timer():
                return fn(*args, **kwargs)

        @wraps(fn)
        async def async_invoke(*args, **kwargs):
            if _active.get() is None and client is not None:
                async with client.trace(label) as root:
                    with root.span(label, kind):
                        return await fn(*args, **kwargs)
            with timer():
                return await fn(*args, **kwargs)

        return async_invoke if iscoroutinefunction(fn) else invoke

    return decorate
