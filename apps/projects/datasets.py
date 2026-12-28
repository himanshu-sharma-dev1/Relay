"""Immutable test cases, including expected holds and independently checked output fields."""

import re

from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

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
    return {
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
    ws, _ = owner(request)
    if request.method == "GET":
        return Response(
            {"datasets": [serialize(d) for d in ws.evaluation_sets.order_by("-id")[:50]]}
        )
    body = request.data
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
    return {"run": run.pk, "matched": all(tests.values()), "tests": tests}
