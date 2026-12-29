"""Explain a saved outcome with independent dimensions. No invocation or mutation."""

from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from . import contracts, receipts, sources
from .access import history_for
from .models import Experiment
from .sources import check, digest


def run_for(ws, actor, value):
    if isinstance(value, str) and value.isascii() and value.isdigit() and len(value) <= 19:
        value = int(value)
    check(type(value) is int and 0 < value < 2**63, "Select an existing trace.")
    return get_object_or_404(history_for(ws, actor).select_related("review", "exchange"), pk=value)


def labeled(ws, actor, run):
    # The original matrix supplies the label. A rescore has its own frozen expectations.
    history = (
        Experiment.objects.filter(dataset__workspace=ws, actor=actor, rescored_from=None)
        .select_related("dataset")
        .order_by("-id")
    )
    for trial in history.iterator(chunk_size=50):
        columns = 2 if trial.candidate_id else 1
        for i, cell in enumerate(trial.cells):
            if cell["run"] == run.id:
                return {
                    "experiment": trial.pk,
                    "dataset": trial.dataset_id,
                    "case": trial.dataset.cases[i // columns],
                    "tests": cell["tests"],
                }
    return {}


def recover(ws, actor, run, target=None):
    if run.retained_input is not None:
        if run.project == "devops" and not run.watch_id and hasattr(run, "invocation"):
            return {"text": "", "key": f"client-{run.id}"}
        return {
            "text": run.retained_input["text"],
            "key": run.retained_input.get("key", "") if run.project == "devops" else "",
        }
    if hasattr(run, "exchange"):
        return {"text": run.exchange.question, "key": ""}
    target = labeled(ws, actor, run) if target is None else target
    if target:
        return {k: target["case"][k] for k in ("text", "key")}
    if (
        run.project in ("support", "invoice")
        and run.source != "Manual input"
        and not run.source.startswith("Client · ")
    ):
        try:
            data = sources.read(run.source)
        except ValidationError:
            return None
        if digest([data["project"], data["text"]]) == run.report.get(
            "source_digest", run.signature
        ):
            return {"text": data["text"], "key": ""}
    return None


def capture(ws, actor, run):
    inputs = recover(ws, actor, run)
    check(inputs, "This trace has no retained input. Copy an authorized source into a new case.")
    _, context, _, _ = sources.source(ws, run.project, inputs["key"], inputs["text"])
    if run.project == "devops":
        check(
            all(run.report.get("evidence", {}).get(k) == v for k, v in context.items()),
            "Build evidence changed. Review the current attempt.",
        )
    expected, passed = (
        ({}, True)
        if run.project == "assistant"
        else contracts.suggested_checks(run.project, context)
    )
    labels = {}
    request = getattr(run, "invocation", None)
    if getattr(request, "delivery", None):
        from apps.gateway.records import expectations

        labels = expectations(request.grant.target, context, expected, passed)
    return {
        "name": f"Trace #{run.id} checks",
        "project": run.project,
        "cases": [
            {
                "name": f"Review #{run.id}",
                **inputs,
                "expect": expected,
                "source_run": run.id,
                "passed": passed,
                "contains": "",
                **labels,
            }
        ],
    }


def price(report):
    calls = [s for s in report.get("trace", []) if s["label"] in ("Generate", "Judge")]
    if calls and all(x.get("usd") is not None for x in calls):
        return sum(x["usd"] for x in calls)
    return None


def completion(run):
    delivery = getattr(getattr(run, "invocation", None), "delivery", None)
    if delivery:
        if delivery.state == "verified":
            return True, "Verified a matching client result for this revision."
        if delivery.state in ("stale", "conflict", "held", "rejected"):
            return False, "Client result " + delivery.state + "."
        return None, "No independent matching receipt yet · " + delivery.state
    if (
        run.project not in ("support", "invoice")
        or run.source == "Manual input"
        or run.source.startswith("Client · ")
    ):
        return None, "No destination check for this source."
    try:
        data = sources.read(run.source)
    except ValidationError:
        return None, "Source unavailable."
    if digest([data["project"], data["text"]]) != run.report.get("source_digest", run.signature):
        return None, "Original source changed."
    state, result, _ = receipts.verified_read(run.source, data, [run])
    if state == "verified" and result["run"] == run.pk:
        return True, "Verified the exact returned draft."
    if state == "conflict":
        return False, "The recorded return does not match this run."
    return None, "No confirmed return for this run."


def reads(report):
    return [
        s.get("tool", s["label"][5:])
        for s in report.get("trace", [])
        if s.get("tool") or s["label"] in ("Read knowledge", "Read builds", "Read queue")
    ]


def dimensions(run, target):
    report = run.report
    checks = report.get("checks", {})
    output = report.get("output", {})
    case = target.get("case", {})
    criteria = target.get("tests", {})
    values = {}

    def add(label, passed, message):
        values[label] = {
            "status": "unknown" if passed is None else "pass" if passed else "fail",
            "evidence": message,
        }

    add("Contract", checks.get("Output contract"), "Required output keys and types.")
    add(
        "Business checks",
        report.get("passed"),
        ", ".join(k for k, v in checks.items() if not v)
        or ("All recorded checks passed." if report.get("passed") else "No valid response."),
    )
    add(
        "Correctness",
        all(criteria.values()) if criteria else None,
        (
            "Dataset #"
            + str(target["dataset"])
            + " · "
            + (", ".join(k for k, v in criteria.items() if not v) or "Matched all labels.")
        )
        if criteria
        else "No reviewed target attached.",
    )
    citation = output.get("citation")
    allowed = {p["ref"] for p in report.get("references", [])}
    if report.get("policy"):
        allowed.add(report["policy"]["id"])
    add(
        "Citation",
        citation in allowed if allowed or citation else None,
        str(citation or "No citation") + " · " + str(len(allowed)) + " recorded sources",
    )
    tools = reads(report)
    requested = case.get("tools", [])
    good = (
        set(requested).issubset(tools)
        and len(set(tools)) == len(tools)
        and all(
            not span.get("error") and span.get("status", "ok") == "ok"
            for span in report.get("trace", [])
            if span.get("tool")
        )
    )
    add(
        "Tool use",
        good if requested or tools else None,
        (", ".join(tools) or "No reads") + " · required " + (", ".join(requested) or "none"),
    )
    policy = {
        k: v for k, v in criteria.items() if k in ("Forbidden phrase absent", "Required phrase")
    }
    add(
        "Policy",
        all(policy.values()) if policy else None,
        ", ".join(k for k in policy if not policy[k])
        or ("Passed phrase checks." if policy else "No phrase policy supplied."),
    )
    add("Completion", *completion(run))
    cost = price(report)
    limits = {k: v for k, v in criteria.items() if k in ("Cost limit", "Latency limit")}
    add(
        "Efficiency",
        all(limits.values()) if limits else None,
        f"{report.get('ms', '—')} ms · "
        + (f"${cost:.7f}" if cost is not None else "Unknown price")
        + (" · limits supplied" if limits else " · no limits"),
    )
    review = getattr(run, "review", None)
    add(
        "Human review",
        review.rating == "good" if review else None,
        review.rating.replace("_", " ") if review else "Unreviewed",
    )
    return values
