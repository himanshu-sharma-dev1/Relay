"""No cookie authorization. Each call needs a scoped client credential."""

from django.conf import settings
from django.db import transaction
from django.db.models import F
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.projects.execution import process
from apps.projects.sources import check, digest
from apps.verification.errors import Stale
from apps.workspaces.personal import ACTOR

from . import data_checks, records, returns
from .access import authenticate, details
from .models import TraceChange
from .telemetry import accept, identifier


def notify(operation):
    TraceChange.objects.bulk_create(
        [TraceChange(trace_id=pk) for pk in operation.reported_traces.values_list("pk", flat=True)]
    )


def receipt(operation):
    run = operation.run
    if not run:
        raise Stale("The request has no receipt yet. Read its status before sending another.")
    return {
        "request_id": operation.request_id,
        **({"simulated": True} if settings.RELAY_EXAMPLES else {}),
        "invocation": operation.id,
        "correlation_id": operation.correlation_id,
        "session_id": operation.session_id,
        "run_id": run.id,
        **(
            {"delivery": returns.summary(operation.delivery)}
            if hasattr(operation, "delivery")
            else {}
        ),
        "model": run.model,
        **{
            k: run.report[k]
            for k in ("agent", "output", "checks", "passed", "judge", "ms", "trace")
        },
    }


def invoke(grant, request, body):
    check(
        {"request_id", "text"}
        <= set(body)
        <= {"request_id", "text", "session_id", "correlation_id", "record"}
        and bool(grant.target) == ("record" in body),
        "Provide request ID and text, with optional session and correlation IDs.",
    )
    context = {k: identifier(body[k]) for k in ("correlation_id", "session_id") if k in body}
    key = identifier(body["request_id"])
    ws = grant.workspace
    fingerprint = digest(body)
    prior = grant.requests.filter(request_id=key).first()
    if prior:
        if prior.fingerprint != fingerprint:
            raise Stale("Choose a new request ID for different input.")
        data = receipt(prior)
        grant.requests.filter(pk=prior.pk).update(replays=F("replays") + 1)
        notify(prior)
        return data
    source = records.normalize(body) if grant.target else None
    if source:
        returns.check_source(grant.target, source)
    task = records.inspect(grant, body)
    task.label = "Client · " + grant.name
    operation, created = grant.requests.get_or_create(
        request_id=key, defaults={"fingerprint": fingerprint, **context}
    )
    if not created:
        raise Stale("The request already exists. Read the receipt.")
    try:
        operation.run = process(
            ws,
            ACTOR,
            task,
            {"remember": bool(source)},
            guard=lambda: authenticate(request).id == grant.id,
        )
    except ValidationError:
        operation.delete()
        raise
    with transaction.atomic():
        operation.save(update_fields=["run"])
        if source:
            returns.create(operation, source)
    return receipt(operation)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def sdk(request, operation):
    grant = authenticate(request)
    body = request.data
    check(isinstance(body, dict), "Provide a JSON object.")
    if operation == "status":
        if not grant.checked:
            grant.checked = timezone.now()
            grant.save(update_fields=["checked"])
        data = details(grant)
    elif operation == "check" and grant.kind == "check":
        data = data_checks.submit(grant, body)
    elif operation == "traces" and grant.kind == "ingest":
        data = accept(grant, body)
    elif operation == "invoke" and grant.kind == "invoke":
        data = invoke(grant, request, body)
    elif operation in ("pull", "verify") and grant.kind == "invoke" and grant.target:
        data = returns.client(grant, operation, body)
    elif operation == "receipt" and grant.kind == "invoke":
        item = get_object_or_404(grant.requests, request_id=identifier(body.get("request_id")))
        data = receipt(item)
        grant.requests.filter(pk=item.pk).update(
            reads=F("reads") + 1,
            read_at=timezone.now(),
            first_read=Coalesce("first_read", timezone.now()),
        )
        notify(item)
    else:
        raise PermissionDenied("This permission does not include that operation.")
    grant.last_used = timezone.now()
    grant.save(update_fields=["last_used"])
    response = Response(data)
    response["Cache-Control"] = "no-store"
    return response
