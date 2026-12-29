"""Optional LangChain Core callback. Only span names, timings and reported usage cross the boundary."""

import re
from asyncio import CancelledError
from threading import Lock

from langchain_core.callbacks import BaseCallbackHandler


class RelayCallback(BaseCallbackHandler):
    def __init__(self, trace):
        self.trace = trace
        self._ids = {}
        self._lock = Lock()

    def start(self, kind, serialized, meta):
        with self._lock:
            key = meta["run_id"]
            parent = self._ids.get(meta.get("parent_run_id"))
            self._ids[key] = len(self.trace.spans)
            label = meta.get("name") or (serialized or {}).get("name") or kind
            node = (meta.get("metadata") or {}).get("langgraph_node")
            safe_node = (
                node
                if isinstance(node, str) and re.fullmatch(r"[\w.:-]{1,96}", node, re.ASCII)
                else None
            )
            self.trace.spans.append(
                {
                    "name": str(label)[:96],
                    **({"node": safe_node} if safe_node else {}),
                    "kind": kind,
                    "parent": parent,
                    "start": self.trace.elapsed(),
                }
            )

    def finish(self, meta, *, failed=False, usage=None, error=None):
        with self._lock:
            index = self._ids.pop(meta["run_id"], None)
            if index is None:
                return
            span = self.trace.spans[index]
            span.update(ms=round(self.trace.elapsed() - span["start"], 3), failed=failed)
            if error:
                span["error"] = error
            if usage:
                counts = usage.get("token_usage") or usage.get("usage_metadata") or {}
                span.update(
                    model=usage.get("model_name") or "unknown",
                    input=counts.get("prompt_tokens", counts.get("input_tokens")),
                    output=counts.get("completion_tokens", counts.get("output_tokens")),
                )

    def on_chain_start(self, serialized, inputs, **kwargs):
        self.start("chain", serialized, kwargs)

    def on_tool_start(self, serialized, input_str, **kwargs):
        self.start("tool", serialized, kwargs)

    def on_retriever_start(self, serialized, query, **kwargs):
        self.start("retrieval", serialized, kwargs)

    def on_llm_start(self, serialized, prompts, **kwargs):
        self.start("model", serialized, kwargs)

    def on_chain_end(self, outputs, **kwargs):
        self.finish(kwargs)

    def on_tool_end(self, output, **kwargs):
        self.finish(kwargs)

    def on_retriever_end(self, documents, **kwargs):
        self.finish(kwargs)

    def on_llm_end(self, response, **kwargs):
        self.finish(kwargs, usage=response.llm_output)

    def on_chain_error(self, error, **kwargs):
        self.finish(
            kwargs,
            failed=True,
            error="cancelled"
            if isinstance(error, CancelledError)
            else "timeout"
            if isinstance(error, TimeoutError)
            else "unknown",
        )

    on_tool_error = on_retriever_error = on_llm_error = on_chain_error
