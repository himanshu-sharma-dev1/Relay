"""Immutable test cases, including expected holds and independently checked output fields."""

import re

from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.workspaces.personal import ACTOR

from . import dimensions
from .access import owner
from .contracts import PROMPTS, suggested_checks
from .sources import check, source


def validate_case(ws, project, case, index):
    check(isinstance(case, dict), f"Row {index} should be an object.")
    name = case.get("name") or f"Case {index}"
    check(
        isinstance(name, str) and 0 < len(name.strip()) <= 120,
        "Name each case with up to 120 characters.",
    )
    check(project == "devops" or not case.get("key"), "Use text for this task.")
    key = case.get("key", "") if project == "devops" else ""
    text = case.get("text", "") if project != "devops" else ""
    source(ws, project, key, text)
    expected = case.get("expect", {})
    check(
        isinstance(expected, dict)
        and len(expected) <= 12
        and all(
            re.fullmatch("[a-z][a-z0-9_]{0,31}", k)
            and (v is None or type(v) is int or isinstance(v, str) and len(v) <= 500)
            for k, v in expected.items()
        ),
        "Expected fields must be a JSON object with string, integer or null values.",
    )
    passed = case.get("passed", True)
    contains = case.get("contains", "")
    excludes = case.get("excludes", "")
    reference = case.get("reference", "")
    check(
        isinstance(excludes, str) and len(excludes) <= 400,
        "Use up to 400 characters for the forbidden phrase.",
    )
    check(
        isinstance(reference, str)
        and len(reference) <= 120
        and (not reference or project == "assistant"),
        "Only a custom assistant can be scored against a knowledge document title.",
    )
    check(
        type(passed) is bool and isinstance(contains, str) and len(contains) <= 400,
        "Choose a verdict and a short phrase.",
    )
    optional = {}
    if case.get("source_run") is not None:
        run = dimensions.run_for(ws, ACTOR, case["source_run"])
        original = dimensions.capture(ws, ACTOR, run)["cases"][0]
        check(
            project == run.project and (text, key) == (original["text"], original["key"]),
            "Keep the source input fixed or detach its trace.",
        )
        optional["source_run"] = run.id
        if "policy" in original:
            optional["policy"] = original["policy"]
    if case.get("policy") is not None:
        check(
            case["policy"] == optional.get("policy"),
            "Keep the policy of the linked application or detach its source.",
        )
    if project == "devops" and key.startswith("client-"):
        check(
            optional.get("policy") == "devops" and key == f"client-{optional.get('source_run')}",
            "Keep this build linked to the original application trace.",
        )
    for field in ("max_ms", "max_microusd"):
        limit = case.get(field)
        if limit is not None:
            check(type(limit) is int and 0 <= limit <= 10**9, "Use nonnegative integer limits.")
            optional[field] = limit
    if case.get("tools") is not None:
        from .registry import TOOLS

        tools = case["tools"]
        check(
            isinstance(tools, list)
            and all(isinstance(x, str) and x in TOOLS for x in tools)
            and len(set(tools)) == len(tools),
            "Choose supported read tools.",
        )
        optional["tools"] = tools
    group = case.get("group", "")
    check(
        isinstance(group, str) and len(group) <= 80 and (not group or group.isprintable()),
        "Use a short case group.",
    )
    if group.strip():
        optional["group"] = group.strip()
    return {
        **optional,
        "name": name.strip(),
        "key": key,
        "text": text,
        "expect": expected,
        "passed": passed,
        "contains": contains.strip(),
        "excludes": excludes.strip(),
        "reference": reference.strip(),
    }


def serialize(dataset):
    return {
        "id": dataset.pk,
        "name": dataset.name,
        "project": dataset.project,
        "cases": dataset.cases,
        "created": dataset.created,
    }


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def datasets(request):
    ws, actor = owner(request)
    if request.method == "GET":
        return Response(
            {"datasets": [serialize(d) for d in ws.evaluation_sets.order_by("-id")[:50]]}
        )
    body = request.data
    if isinstance(body, dict) and body.get("op") == "trace":
        return Response(
            dimensions.capture(ws, actor, dimensions.run_for(ws, actor, body.get("run")))
        )
    if isinstance(body, dict) and body.get("op") == "capture":
        project = body.get("project")
        key = body.get("key")
        check(
            project in ("devops", "support", "invoice") and isinstance(key, str) and key,
            "Choose a connected source.",
        )
        _, data, name, _ = source(ws, project, key, None)
        expect, passed = suggested_checks(project, data)
        case = {
            "name": name,
            "text": data.get("text", ""),
            "key": key if project == "devops" else "",
            "expect": expect,
            "passed": passed,
            "contains": "",
        }
        return Response({"name": name + " checks", "project": project, "cases": [case]})
    check(isinstance(body, dict) and body.get("op") == "save", "Save a new dataset.")
    return Response(serialize(create(ws, body)))


def create(ws, body):
    project = body.get("project")
    name = body.get("name")
    rows = body.get("cases")
    check(isinstance(project, str) and project in PROMPTS, "Choose a task.")
    check(
        isinstance(name, str) and 0 < len(name.strip()) <= 90,
        "Give the dataset a name of up to 90 characters.",
    )
    check(isinstance(rows, list) and 1 <= len(rows) <= 20, "Include between 1 and 20 test cases.")
    cases = [validate_case(ws, project, row, i) for i, row in enumerate(rows, 1)]
    return ws.evaluation_sets.create(name=name.strip(), project=project, cases=cases)


def assess(run, case):
    report = run.report
    output = report["output"]
    tests = {
        "Generation succeeded": bool(output)
        and not any(s.get("error") and s["label"] == "Generate" for s in report["trace"]),
        "Output contract": report["checks"].get("Output contract", False),
        "Expected verdict": report["passed"] == case["passed"],
    }
    if case.get("policy"):
        tests["Client rules applied"] = case["policy"] == report.get("client_policy")
    for field, expected in case["expect"].items():
        tests["Field · " + field] = field in output and output[field] == expected
    if case["contains"]:
        tests["Required phrase"] = any(
            case["contains"].casefold() in v.casefold()
            for v in output.values()
            if isinstance(v, str)
        )
    if excluded := case.get("excludes"):
        tests["Forbidden phrase absent"] = all(
            excluded.casefold() not in v.casefold() for v in output.values() if isinstance(v, str)
        )
    if reference := case.get("reference"):
        tests["Cited document"] = any(
            paper.get("ref") == output.get("citation") and paper["title"] == reference
            for paper in report.get("references", [])
        )
    if case.get("tools"):
        observed = dimensions.reads(report)
        tests["Required tools"] = (
            set(case["tools"]).issubset(observed)
            and len(set(observed)) == len(observed)
            and all(
                s.get("status", "ok") == "ok"
                for s in report["trace"]
                if s.get("tool") in case["tools"]
            )
        )
    if case.get("max_ms") is not None:
        tests["Latency limit"] = report.get("ms") is not None and report["ms"] <= case["max_ms"]
    if case.get("max_microusd") is not None:
        cost = dimensions.price(report)
        tests["Cost limit"] = (
            cost is not None and round(cost * 1_000_000, 3) <= case["max_microusd"]
        )
    return {"run": run.pk, "matched": all(tests.values()), "tests": tests}
