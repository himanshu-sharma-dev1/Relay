"""No cookie authorization. Each call needs a scoped client credential."""

from django.db.models import F
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.projects.execution import inspect, process
from apps.projects.sources import check, digest
from apps.verification.errors import Stale
from apps.workspaces.personal import ACTOR

from .access import authenticate, details
from .telemetry import accept, identifier


def receipt(operation):
    run = operation.run
    if not run:
        raise Stale("The request has no receipt yet. Read its status before sending another.")
    return {
        "request_id": operation.request_id,
        "run_id": run.id,
        "model": run.model,
        **{
            k: run.report[k]
            for k in ("agent", "output", "checks", "passed", "judge", "ms", "trace")
        },
    }


def invoke(grant, request, body):
    check(set(body) == {"request_id", "text"}, "Provide request_id and text only.")
    key = identifier(body["request_id"])
    ws = grant.workspace
    rev = grant.revision
    fingerprint = digest(body)
    prior = grant.requests.filter(request_id=key).first()
    if prior:
        if prior.fingerprint != fingerprint:
            raise Stale("Choose a new request ID for different input.")
        data = receipt(prior)
        grant.requests.filter(pk=prior.pk).update(replays=F("replays") + 1)
        return data
    task = inspect(
        ws, ACTOR, {"project": rev.agent.project, "text": body["text"], "revision": rev.id}
    )
    task.label = "Client · " + grant.name
    operation, created = grant.requests.get_or_create(
        request_id=key, defaults={"fingerprint": fingerprint}
    )
    if not created:
        raise Stale("The request already exists. Read the receipt.")
    try:
        operation.run = process(
            ws, ACTOR, task, {}, guard=lambda: authenticate(request).id == grant.id
        )
    except ValidationError:
        operation.delete()
        raise
    operation.save(update_fields=["run"])
    return receipt(operation)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def sdk(request, operation):
    grant = authenticate(request)
    body = request.data
    check(isinstance(body, dict), "Provide a JSON object.")
    if operation == "status":
        data = details(grant)
    elif operation == "traces" and grant.kind == "ingest":
        data = accept(grant, body)
    elif operation == "invoke" and grant.kind == "invoke":
        data = invoke(grant, request, body)
    elif operation == "receipt" and grant.kind == "invoke":
        item = get_object_or_404(grant.requests, request_id=identifier(body.get("request_id")))
        data = receipt(item)
        grant.requests.filter(pk=item.pk).update(reads=F("reads") + 1, read_at=timezone.now())
    else:
        raise PermissionDenied("This permission does not include that operation.")
    grant.last_used = timezone.now()
    grant.save(update_fields=["last_used"])
    response = Response(data)
    response["Cache-Control"] = "no-store"
    return response
