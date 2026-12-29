"""Run deterministic steps to the next explicit boundary. Never repeat an ambiguous write."""

from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.http import Http404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.projects.access import history_for
from apps.projects.sources import check, digest
from apps.verification.errors import Stale

from . import dispatch, operations, planning
from .models import Execution
from .schema import MODELS, READS

RECHECK = ("pending", "unknown", "mismatch", "missing", "duplicate")
ALLOWED = {
    "ready": ("advance", "cancel"),
    "waiting": ("advance", "cancel"),
    "review": ("approve", "reject", "renew", "cancel"),
    "inspect": ("inspect", "generate", "cancel"),
    "subflow": ("collect", "cancel"),
    "failed": ("retry", "cancel"),
    **{v: ("recheck",) for v in RECHECK},
}


def step_values(run):
    return {row.node: row.output for row in run.attempts.filter(status="complete").order_by("id")}


def propose(run, node, following, values):
    run.expires = timezone.now() + timedelta(minutes=10)
    proposal = {
        "action": node["config"]["note"],
        "reviewer": run.actor,
        "revision": run.edition.version,
        "source": run.fingerprint,
        "expires": run.expires.isoformat(),
        "run": run.id,
        "target": dispatch.target(run, following["config"]["scenario"])
        if following["kind"] == "n8n"
        else {"continue_to": following["key"]},
        "evidence": digest(values),
    }
    run.proposal = {**proposal, "signature": digest(proposal)}
    return run.proposal


def validate(ws, run, node, action, body, values):
    if body.get("version") != run.version or action not in ALLOWED.get(run.state, ()):
        raise Stale("This run changed. Refresh and inspect its current step.")
    if action == "cancel":
        return
    if action != "recheck":
        planning.recheck(ws, run)
    if run.state == "waiting" and run.wake > timezone.now():
        raise Stale("This wait has not elapsed.")
    if action in ("approve", "reject"):
        if (
            run.expires <= timezone.now()
            or run.proposal["signature"] != body.get("signature")
            or run.proposal["evidence"] != digest(values)
        ):
            raise Stale("This approval has expired or changed. Review a fresh proposal.")
    if action in ("inspect", "generate"):
        prepared, preview = operations.inspect(ws, run, node, values)
        if action == "inspect":
            return preview
        if preview["signature"] != body.get("signature"):
            raise Stale("The model input changed. Inspect it again.")
        return prepared
    if action == "collect":
        child = (
            run.attempts.filter(
                node=node["key"], pipeline__pipeline__workspace=ws, pipeline__actor=run.actor
            )
            .last()
            .pipeline
        )
        if child.state in ("ready", "review"):
            raise Stale("Finish the linked pipeline before collecting its result.")
        return child


@transaction.atomic
def persist(run, attempt, status, result):
    attempt.output = result
    attempt.status = status
    attempt.finished = timezone.now()
    attempt.save()
    changed = Execution.objects.filter(pk=run.pk, version=run.version, lease=run.lease)
    run.version += 1
    if not changed.update(
        version=run.version,
        cursor=run.cursor,
        state=run.state,
        wake=run.wake,
        updated=timezone.now(),
        proposal=run.proposal,
        expires=run.expires,
    ):
        raise Stale("Another execution acquired this step. Reload its evidence.")


def process(ws, run, node, graph, values, action, prepared, guard):
    k = node["kind"]
    target = node["next"]
    if k == "n8n" and action != "cancel":
        if run.attempts.filter(kind=k).exists():
            # A crash between intent and the receipt must not send the handoff twice.
            if run.enquiry_id:
                run.cursor = target
                run.state = "unknown"
            else:
                run.state = "held"
            Execution.objects.filter(pk=run.pk, lease=run.lease).update(
                state=run.state, cursor=run.cursor
            )
            return
        dispatch.require_lab()
        planning.recheck(ws, run)
        if (
            not run.expires
            or run.expires <= timezone.now()
            or not run.attempts.filter(kind="review", status="complete", action="approve").exists()
        ):
            raise Stale("A current approval is required before dispatch.")
    attempt = run.attempts.create(node=node["key"], kind=k, action=action)
    status = "complete"
    run.state = "ready"
    try:
        if action == "cancel":
            result = {"cancelled": True}
            run.state = "cancelled"
        elif k == "review":
            if action in ("approve", "reject"):
                approved = action == "approve"
                result = {"approved": approved, "proposal": run.proposal, "reviewer": run.actor}
                target = target if approved else node["otherwise"]
            elif graph[target]["kind"] == "n8n" and any(
                v.get("passed") is False or v.get("status") in ("partial", "empty")
                for v in values.values()
            ):
                result = {
                    "reason": "Held. Resolve failed checks and incomplete reads before delivery."
                }
                run.state = "held"
            else:
                result = propose(run, node, graph[target], values)
                run.state = "review"
                status = "paused"
        elif k in MODELS:
            if action == "generate":
                result = operations.generate(ws, run, attempt, prepared, guard)
                if k == "pipeline":
                    run.state = "subflow"
                    status = "paused"
            elif action == "collect":
                child = prepared
                attempt.pipeline = child
                if child.state == "complete" and child.runs:
                    attempt.trace = history_for(ws, run.actor).get(pk=child.runs[-1])
                    result = operations.trace_output(attempt.trace)
                else:
                    result = {"passed": False, "child": child.state}
            else:
                status = "paused"
                result = {"step": "Inspect the prompt before continuing."}
                run.state = "inspect"
        elif k == "wait":
            if run.wake is None:
                run.wake = timezone.now() + timedelta(seconds=node["config"]["seconds"])
                result = {"until": run.wake.isoformat()}
                status = "paused"
                run.state = "waiting"
            else:
                result = {"resumed": timezone.now().isoformat()}
                run.wake = None
        else:
            result = operations.automatic(ws, run, node, values)
            if k in READS and result["status"] not in ("ok", "empty", "partial"):
                status = run.state = "failed"
            elif k in ("condition", "evaluate"):
                if not result.get("matched", result.get("passed")):
                    target = node["otherwise"]
            elif k == "receipt" and result["status"] != "verified":
                run.state = result["status"]
                status = "observed"
            elif k == "finish":
                run.state = node["config"]["outcome"]
                if values and any(v.get("passed") is False for v in values.values()):
                    run.state = "held"
                if run.enquiry_id and run.state == "done":
                    run.state = "verified"
                result = {"outcome": run.state}
    except (ValidationError, Http404, OSError) as exc:
        detail = (
            exc.detail.get("detail")
            if isinstance(exc, ValidationError) and isinstance(exc.detail, dict)
            else None
        )
        result = {
            "error": str(detail or "Unable to access this step. Check the source and permissions.")[
                :280
            ]
        }
        status = "failed"
        run.state = (
            "failed" if k not in ("n8n", "receipt") else ("unknown" if run.enquiry_id else "held")
        )
        if k == "n8n" and run.enquiry_id:
            run.cursor = target
    if status == "complete":
        values[node["key"]] = result
    if run.state == "ready":
        run.cursor = target
    persist(run, attempt, status, result)


def transition(ws, run, body, guard):
    graph = {n["key"]: n for n in run.edition.nodes}
    action = body.get("op")
    check(isinstance(action, str), "Choose a workflow action.")
    marker = timezone.now()
    claim = Execution.objects.filter(pk=run.id, version=run.version).filter(
        Q(lease=None) | Q(lease__lt=marker - timedelta(minutes=4))
    )
    if not claim.update(lease=marker):
        raise Stale("This step is busy. Reload its evidence.")
    run.lease = marker
    try:
        values = step_values(run)
        prepared = validate(ws, run, graph[run.cursor], action, body, values)
        if action == "inspect":
            return prepared
        for _ in range(len(graph)):
            if not guard():
                raise PermissionDenied()
            process(ws, run, graph[run.cursor], graph, values, action, prepared, guard)
            if run.state != "ready":
                break
            action = "continue"
    finally:
        Execution.objects.filter(pk=run.pk, lease=marker).update(lease=None)
        run.lease = None
