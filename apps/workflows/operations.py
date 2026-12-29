"""Side-effect-free routing, bounded reads and inspectable project calls."""

from concurrent.futures import ThreadPoolExecutor

from django.conf import settings
from django.shortcuts import get_object_or_404

from apps.projects import dimensions, execution, pipelines, toolbox
from apps.projects.access import history_for
from apps.projects.contracts import PROMPTS, prepare
from apps.projects.observe import budget
from apps.projects.sources import check, digest
from apps.verification.errors import Stale
from examples.fielddesk.orders import lookup

from . import dispatch
from .schema import READS, TRIGGERS


def field(outputs, path):
    key, name = path.split(".")
    value = outputs.get(key, {}).get(name)
    if value is None:
        return ""
    return str(value).lower() if isinstance(value, bool) else str(value)


def parcel(reference):
    value = lookup(reference)
    return {"reference": reference, "status": "ok" if value else "empty", "result": value}


def read(ws, run, kind, c, outputs):
    if kind in ("batch", "parallel"):
        refs = c["references"]
        if kind == "parallel":
            with ThreadPoolExecutor(max_workers=3) as pool:
                items = list(pool.map(parcel, refs))
        else:
            items = [parcel(n) for n in refs]
        count = sum(i["status"] == "ok" for i in items)
        return {"items": items, "status": "partial" if count < len(items) else "ok", "count": count}
    if kind == "http":
        status = dispatch.check_lab()
        return {"status": "ok" if all(status.values()) else "unavailable", "services": status}
    if kind == "database":
        if c["table"] == "runs":
            runs = list(history_for(ws, run.actor).values("id", "model", "project")[:8])
            return {"status": "ok" if runs else "empty", "count": len(runs), "result": runs}
        tool, args = c["table"], {}
    elif kind == "retrieve":
        tool, args = "knowledge", {"query": field(outputs, c["path"])}
    else:
        tool, args = kind, {"reference": field(outputs, c["path"])}
    event = toolbox.execute(ws, run.actor, tool, args)
    value = event["result"]
    return {
        **event,
        "state": value.get("state", "") if isinstance(value, dict) else "",
        "count": len(value) if isinstance(value, list) else int(bool(value)),
    }


def automatic(ws, run, node, outputs):
    k, c = node["kind"], node["config"]
    if k in TRIGGERS:
        return run.source
    if k in READS:
        return read(ws, run, k, c, outputs)
    if k == "map":
        value = c.get("prefix", "") + field(outputs, c["path"]) + c.get("suffix", "")
        check(len(value) <= 6000, "Mapped value exceeds 6,000 characters.")
        return {"value": value}
    if k == "condition":
        a = field(outputs, c["path"]).casefold()
        b = c.get("value", "").casefold()
        op = c["operator"]
        if op == "greater":
            try:
                match = float(a) > float(b)
            except ValueError:
                match = False
        else:
            match = {"exists": bool(a), "contains": b in a, "is": a == b, "is_not": a != b}[op]
        return {"matched": match, "observed": a[:180]}
    if k == "evaluate":
        trace = outputs[c["from_step"]].get("trace")
        if not trace:
            return {"passed": False, "reason": "The pipeline did not finish."}
        model = get_object_or_404(history_for(ws, run.actor), pk=trace)
        rows = dimensions.dimensions(model, {})
        passed = (
            bool(model.report.get("passed"))
            and outputs[c["from_step"]]["passed"]
            and not any(x["status"] == "fail" for x in rows.values())
        )
        return {"passed": passed, "dimensions": rows, "trace": trace}
    if k == "n8n":
        return dispatch.launch(ws, run, node)
    if k == "receipt":
        return dispatch.verify(run)
    if k == "finish":
        return {"outcome": c["outcome"]}
    raise Stale("This node needs operator input.")


def inspect(ws, run, node, outputs):
    c = node["config"]
    text = field(outputs, c["path"])
    if node["kind"] == "pipeline":
        template = get_object_or_404(ws.agent_pipelines, pk=c["pipeline"])
        sigs, preview = pipelines.setup(ws, run.actor, template, text)
        return (template, sigs, text), {
            **preview,
            "pipeline": template.name,
            "signature": digest([run.pk, run.version, preview["signature"]]),
        }
    body = {"text": text, "remember": True}
    if node["kind"] == "agent":
        rev = execution.get_revision(ws, c["revision"])
        body.update(revision=rev.pk, project=rev.agent.project)
    else:
        body.update(project=c["project"], judge=c.get("judge", False))
    task = execution.inspect(ws, run.actor, body)
    rev = task.revision
    config = rev.config if rev else body
    preview = {
        "input": prepare(task.project, task.data),
        "instruction": rev.prompt if rev else PROMPTS[task.project],
        "calls": 1 + int(config.get("judge", False)),
        "tools": task.spans,
        "model": config.get("model") or settings.RELAY_GEMINI_MODEL,
        "judge_model": (config.get("judge_model") or settings.RELAY_GEMINI_MODEL)
        if config.get("judge")
        else "",
    }
    return (task, body), {
        **preview,
        "signature": digest(
            [
                run.pk,
                run.version,
                task.signature,
                {k: v for k, v in preview.items() if k != "tools"},
            ]
        ),
        "budget": budget(),
    }


def trace_output(trace):
    return {**trace.report["output"], "trace": trace.id, "passed": trace.report["passed"]}


def generate(ws, run, attempt, prepared, guard):
    if attempt.kind == "pipeline":
        template, sigs, text = prepared
        attempt.pipeline = template.attempts.create(actor=run.actor, text=text, signatures=sigs)
        return {"pipeline": attempt.pipeline_id}
    task, body = prepared
    task.label = "Manual input"
    trace = execution.process(ws, run.actor, task, body, guard=guard)
    attempt.trace = trace
    return trace_output(trace)
