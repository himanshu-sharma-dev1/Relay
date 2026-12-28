"""Compare two flow definitions against one bounded, read-only evidence sample."""

from collections import Counter

from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from django.utils import timezone

from apps.ingestion.models import Delivery
from apps.operations.routing import operators
from apps.verification.models import Observation

from .engine import inspect
from .models import Revision
from .schema import ACTIONS, check, compile_graph, positive

LIMIT = 200


def sample(ws, query):
    cases = ws.enquiry_set.select_related("workspace", "incident").prefetch_related(
        Prefetch(
            "observations",
            queryset=Observation.objects.defer("jobs").order_by("-pk")[:1],
            to_attr="latest_observation",
        ),
        Prefetch(
            "deliveries", queryset=Delivery.objects.order_by("-pk")[:1], to_attr="latest_attempt"
        ),
    )
    if query:
        cases = cases.filter(external_id__icontains=query)
    return list(cases.order_by("-pk")[: LIMIT + 1])


def effect_key(result):
    if result["blocked"]:
        return None
    # Paths may be rearranged without changing what the operator would approve.
    return [(s["kind"], s["value"]) for s in result["steps"] if s["kind"] in ACTIONS]


def rehearse(ws, actor, plan, data):
    query = data.get("q", "")
    check(isinstance(query, str) and len(query) <= 80, "Use up to 80 characters to find enquiries.")
    baseline = None
    base_label = None
    if "baseline" in data:
        reference = data["baseline"]
        check(isinstance(reference, dict), "Choose a saved flow version.")
        prior = get_object_or_404(
            Revision,
            flow__workspace=ws,
            flow_id=positive(reference.get("id")),
            version=positive(reference.get("version")),
        )
        baseline = compile_graph({"name": prior.name, "graph": prior.graph})
        base_label = f"{prior.name} · v{prior.version}"

    rows = sample(ws, query)
    team, now = operators(ws), timezone.now()
    visits, branches = Counter(), Counter()
    paths = set()
    cases = []
    for row in rows[:LIMIT]:
        incident = getattr(row, "incident", None)
        obs = next(iter(row.latest_observation), None)
        latest = next(iter(row.latest_attempt), None)
        active = incident if incident and incident.status == "open" else None
        evidence = row, obs, latest, active
        trace = inspect(plan, actor, evidence, team, now)
        steps = trace["steps"]
        visits.update(s["id"] for s in steps)
        branches.update(f"{s['id']}:{s['port']}" for s in steps if s["port"])
        paths.add(tuple((s["id"], s["port"]) for s in steps))
        case = {
            "id": row.pk,
            "key": row.external_id,
            "status": obs.status if obs else "pending",
            "effects": trace["effects"],
            "blocked": trace["blocked"],
            "path": [s["id"] for s in steps],
        }
        if baseline:
            original = inspect(baseline, actor, evidence, team, now)
            case.update(
                previous=original["effects"],
                wasBlocked=original["blocked"],
                changed=effect_key(trace) != effect_key(original),
            )
        cases.append(case)
    return {
        "asOf": now,
        "baseline": base_label,
        "limit": LIMIT,
        "truncated": len(rows) > LIMIT,
        "visits": dict(visits),
        "branches": dict(branches),
        "paths": len(paths),
        "cases": cases,
    }
