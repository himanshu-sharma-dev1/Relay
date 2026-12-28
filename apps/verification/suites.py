"""Validate and exercise the same scenario pack from the console and the CLI."""

from dataclasses import asdict
from time import perf_counter

from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from .rules import DEADLINE, decide
from .scenarios import fixtures


class Flag(serializers.BooleanField):
    def to_internal_value(self, data):
        if type(data) is not bool:
            self.fail("invalid", input=data)
        return data


class Job(serializers.Serializer):
    job_id = serializers.CharField(max_length=100)
    enquiry_id = serializers.CharField(max_length=80)
    branch = serializers.CharField(max_length=80)
    owner = serializers.CharField(max_length=100, allow_null=True, allow_blank=True)


class Case(serializers.Serializer):
    case_id = serializers.RegexField(r"^[\w-]+$", max_length=64)
    enquiry_id = serializers.CharField(max_length=80, allow_null=True)
    branch = serializers.CharField(max_length=80)
    age_seconds = serializers.IntegerField(min_value=0, max_value=604800)
    attempt = serializers.ChoiceField(
        choices=("submitted", "success", "timeout", "error", "no_trigger")
    )
    complete = Flag()
    fresh = Flag()
    expected = serializers.ChoiceField(
        choices=("verified", "missing", "pending", "duplicate", "mismatch", "unknown")
    )
    jobs = Job(many=True, max_length=12)


class Pack(serializers.Serializer):
    schema_version = serializers.IntegerField(min_value=1, max_value=1)
    deadline_seconds = serializers.IntegerField(min_value=DEADLINE, max_value=DEADLINE)
    cases = Case(many=True, min_length=1, max_length=30)

    def validate_cases(self, cases):
        if len({c["case_id"] for c in cases}) != len(cases):
            raise serializers.ValidationError("Use a unique name for each scenario.")
        return cases


def validate(serializer):
    if serializer.is_valid():
        return serializer.validated_data
    location = []
    error = serializer.errors
    while isinstance(error, (dict, list)):
        if isinstance(error, dict):
            field = next(iter(error))
            if field != "non_field_errors":
                location.append(
                    str(field + 1) if isinstance(field, int) else field.replace("_", " ")
                )
            error = error[field]
        else:
            index = next(i for i, child in enumerate(error) if child)
            error = error[index]
            if isinstance(error, (dict, list)):
                location.append(str(index + 1))
    label = " ".join(location).capitalize() or "Scenario"
    raise ValidationError({"detail": f"{label} · {error}"})


def builtins():
    return {"schema_version": 1, "deadline_seconds": DEADLINE, "cases": fixtures()}


def verdict(case, **changes):
    args = {
        k: case[k] for k in ("enquiry_id", "branch", "age_seconds", "fresh", "complete", "jobs")
    }
    return decide(**{**args, **changes})


def evaluate(case):
    decision = asdict(verdict(case))
    status = decision["status"]
    return {
        "name": case["case_id"],
        "expected": case["expected"],
        "actual": status,
        "reason": decision["reason"],
        "passed": case["expected"] == status,
    }


def preview(case):
    job = {
        "job_id": "J-1",
        "branch": case["branch"],
        "owner": "demo",
        "enquiry_id": case["enquiry_id"],
    }
    return {
        **evaluate(case),
        "beforeDeadline": verdict(case, age_seconds=DEADLINE - 1).status,
        "atDeadline": verdict(case, age_seconds=DEADLINE).status,
        "withStaleRead": verdict(case, fresh=False).status,
        "withCorrectJob": verdict(case, jobs=[job], fresh=True, complete=True).status,
    }


def run(pack):
    start = perf_counter()
    results = [evaluate(case) for case in pack["cases"]]
    return {
        "results": results,
        "passed": sum(r["passed"] for r in results),
        "elapsedMs": round((perf_counter() - start) * 1000, 3),
    }
