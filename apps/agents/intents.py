"""Parse references on the server. No raw prompt or identifiers travel to the planner."""

import re
from dataclasses import dataclass

from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from apps.builds.models import Build
from apps.builds.services import find, visible
from apps.verification.selectors import rows_with_outcome


@dataclass(frozen=True)
class Recipe:
    title: str
    first: str
    choices: tuple[str, ...]
    guide: str


RECIPES = {
    "silent": Recipe(
        "Silent failures",
        "find_silent_failures",
        ("compare_branches", "read_deadlines", "check_quality"),
        "Compare the automation claim with the actual record before retrying.",
    ),
    "case": Recipe(
        "Case investigation",
        "read_case",
        ("read_attempts", "retry_guard", "read_revisions"),
        "Use the latest complete destination read to decide what to do.",
    ),
    "safety": Recipe(
        "Retry safety",
        "read_case",
        ("retry_guard", "read_attempts", "read_revisions"),
        "No retry was sent. Check for an existing job first.",
    ),
    "overdue": Recipe(
        "Response deadlines",
        "read_deadlines",
        ("read_incidents", "find_silent_failures", "compare_branches"),
        "Acknowledge urgent work before handing it to another operator.",
    ),
    "incidents": Recipe(
        "Open incidents",
        "read_incidents",
        ("read_deadlines", "compare_branches", "check_quality"),
        "Resolve the highest-priority cases using the board.",
    ),
    "unknown": Recipe(
        "Evidence quality",
        "check_quality",
        ("read_incidents", "read_deadlines", "compare_branches"),
        "Restore visibility and read the destination again before deciding that a job is missing.",
    ),
    "branches": Recipe(
        "Branch comparison",
        "compare_branches",
        ("find_silent_failures", "check_quality", "read_deadlines"),
        "Check the sample size and missing evidence for each branch.",
    ),
    "build": Recipe(
        "Build investigation",
        "read_build",
        ("inspect_jobs", "compare_runs", "read_failures"),
        "Read the failed step in GitHub before changing the workflow.",
    ),
    "builds": Recipe(
        "Build reliability",
        "read_failures",
        ("inspect_jobs", "compare_runs", "build_totals"),
        "Choose a failed attempt and compare it with a successful run of the same workflow.",
    ),
    "runtimes": Recipe(
        "Runtime comparison",
        "compare_runs",
        ("build_totals", "read_failures", "inspect_jobs"),
        "Compare the same branch and workflow. A slower run alone cannot prove a regression.",
    ),
    "shift": Recipe(
        "Shift briefing",
        "shift_totals",
        ("find_silent_failures", "read_deadlines", "check_quality", "read_failures"),
        "Review silent failures first, then verify unknown outcomes.",
    ),
}


@dataclass
class Context:
    workspace: object
    actor: str
    intent: str
    case: object | None
    build: object | None
    watch: object | None
    mine: bool

    @property
    def recipe(self):
        return RECIPES[self.intent]


def ident(value):
    if type(value) is not int or not 1 <= value < 2**63:
        raise ValidationError({"detail": "Choose a valid case or attempt."})
    return value


def resolve(ws, actor, data):
    if not isinstance(data, dict) or set(data) - {
        "question",
        "mode",
        "case",
        "build",
        "watch",
        "intent",
    }:
        raise ValidationError({"detail": "Send one investigation request."})
    question = data.get("question")
    if (
        not isinstance(question, str)
        or not 1 <= len(question.strip()) <= 400
        or data.get("mode", "guided") not in ("guided", "hosted")
    ):
        raise ValidationError(
            {"detail": "Ask a question in up to 400 characters and choose a supported mode."}
        )
    q = question.strip().lower()
    match = re.search(r"\b(?:enq|sim|lab|ref)-[a-z0-9_-]{1,76}\b", q)
    run = re.search(r"(?:#|\b(?:run|build)\s+)(\d{1,12})(?:\.(\d{1,8}))?", q)
    watches = visible(ws)
    monitor = (
        get_object_or_404(watches, pk=ident(data["watch"]))
        if "watch" in data
        else watches.order_by("repo").first()
    )
    build = find(ws, ident(data["build"])) if "build" in data else None
    if build:
        monitor = build.watch
    builds = Build.objects.filter(watch=monitor).order_by("-updated", "-attempt")
    if run:
        candidates = builds.filter(number=int(run[1]))
        if run[2]:
            candidates = candidates.filter(attempt=int(run[2]))
        build = candidates.first()
    rows = rows_with_outcome(ws).select_related("workspace", "incident")
    row = get_object_or_404(rows, pk=ident(data["case"])) if "case" in data else None
    if match:
        row = rows.filter(external_id__iexact=match.group()).first()
    if "intent" in data:
        intent = data["intent"]
        if not isinstance(intent, str) or intent not in RECIPES:
            raise ValidationError({"detail": "Choose a supported investigation."})
    elif re.search(
        r"\b(slow\w*|runtime|faster|performance|duration|latency|compare runs)\b", q
    ) and (monitor or run):
        intent = "runtimes"
    elif run or build and re.search(r"\b(step|job|why|explain|this|compare)\b", q):
        intent = "build"
    elif re.search(r"\b(builds?|ci|github|actions|pipelines?|deployments?|tests?)\b", q):
        intent = "builds"
    elif re.search(r"\b(retry|replay|safe|resend|recreate|re-run)\b", q):
        intent = "safety"
    elif match:
        intent = "case"
    elif re.search(r"\b(silent|success\w*|succeed\w*|false positive\w*)\b", q):
        intent = "silent"
    elif re.search(r"\b(overdue|sla|late|deadlines?|breach\w*)\b", q):
        intent = "overdue"
    elif re.search(r"\b(branch\w*|region\w*|worst)\b", q):
        intent = "branches"
    elif re.search(r"\b(unknown\w*|uncertain\w*|unavailable|stale|quality|incomplete)\b", q):
        intent = "unknown"
    elif re.search(r"\b(incidents?|critical|urgent|assigned|unassigned|priority|triage)\b", q):
        intent = "incidents"
    elif row and not re.search(r"\b(shift|summary|summarize|brief\w*|overview)\b", q):
        intent = "case"
    elif ws.enquiry_set.exists() or not monitor:
        intent = "shift"
    else:
        intent = "builds"
    if not run and not build and monitor:
        build = (
            builds.filter(
                conclusion__in=["failure", "timed_out", "startup_failure", "action_required"]
            ).first()
            or builds.first()
        )
    return Context(ws, actor, intent, row, build, monitor, bool(re.search(r"\b(my|mine)\b", q)))
