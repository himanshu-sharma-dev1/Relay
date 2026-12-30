"""An invocation receipt, a reviewed draft and a verified destination are distinct facts."""

from datetime import timedelta

from django.core import signing
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.projects.access import owner
from apps.projects.invoices import verify_invoice
from apps.projects.pipelines import pk
from apps.projects.sources import check, digest
from apps.verification.errors import Stale

from . import records
from .access import enabled
from .models import ClientReturn
from .records import read
from .telemetry import identifier

SALT = "relay.return.v1"


def check_source(kind, source):
    observation = read(kind, source["id"])
    if not observation or digest(observation["source"]) != digest(source):
        raise Stale(
            "Could not match this source version. Check the app and inspect the source again."
        )
    if observation["receipt"] is not None:
        raise Stale("This record already has a saved result. Create a new source revision.")


def create(operation, source):
    records.policy(operation.grant.target, source, operation.run)
    return ClientReturn.objects.create(
        request=operation,
        source_id=source["id"],
        source_version=source["version"],
        source_digest=digest(source),
        state="review" if operation.run.report["passed"] else "held",
    )


def summary(row):
    req = row.request
    return {
        "id": row.pk,
        "kind": req.grant.target,
        "name": req.grant.application.name,
        "source_id": row.source_id,
        "source_version": row.source_version,
        "state": row.effective_state,
        "run": req.run_id,
        "request": req.pk,
        "request_id": req.request_id,
        "expires": row.expires,
        "reviewer": row.reviewer,
        "updated": row.updated,
    }


def payload(row):
    req = row.request
    return {
        "kind": req.grant.target,
        "source_id": row.source_id,
        "version": row.source_version,
        "request_id": req.request_id,
        "run_id": req.run_id,
        "output": req.run.report["output"],
        "decision": row.decision,
    }


def detail(row):
    run = row.request.run
    return {
        **summary(row),
        "source": (run.retained_input or {}).get("text") or run.report.get("evidence"),
        "references": run.report.get("references", []),
        "result": run.report["output"],
        "checks": run.report.get("checks", {}),
        "judge": run.report.get("judge"),
        "agent": run.report.get("agent"),
        "decided": row.decided,
        "reason": row.reason,
        "enabled": enabled(row.request.grant),
        "reads": list(
            row.observations.order_by("-id").values("id", "state", "evidence", "created")[:20]
        ),
    }


def identity(row):
    return [row.pk, row.source_digest, digest(payload(row)), row.request.grant_id]


def inspect(row):
    remote = read(row.request.grant.target, row.source_id)
    if not remote:
        return "unknown", {"reason": "No complete source and receipt read."}
    if digest(remote["source"]) != row.source_digest:
        return "stale", {"reason": "The source changed after generation."}
    receipt = remote["receipt"]
    if receipt is not None:
        expected = payload(row)
        if row.decision and row.decided and digest(receipt) == digest(expected):
            return "verified", {
                "reason": "Exact source, version, decision and output matched.",
                "version": row.source_version,
                "run": row.request.run_id,
            }
        differing = [
            k
            for k in expected
            if not isinstance(receipt, dict) or digest(receipt.get(k)) != digest(expected[k])
        ]
        return "conflict", {
            "reason": "Unexpected result or approval reference.",
            "fields": differing,
        }
    if row.state == "rejected":
        return "rejected", {"reason": "The operator declined this version."}
    if (
        row.state in ("verified", "conflict")
        or row.observations.filter(state__in=["verified", "conflict"]).exists()
    ):
        return "conflict", {"reason": "Previously observed result is no longer present."}
    # Keep earlier receipts as historical observations. Before releasing an uncollected
    # draft, enforce the current invoice rules even if the saved report predates them.
    if row.request.grant.target == "invoice" and not all(
        verify_invoice(remote["source"]["text"], row.request.run.report["output"]).values()
    ):
        return "held", {"reason": "Invoice failed current checks. Inspect a new source revision."}
    if row.decision:
        if row.expires <= timezone.now():
            return "expired", {"reason": "Approval expired before receipt."}
        return "approved", {"reason": "Awaiting a saved result from the client."}
    return ("review" if row.request.run.report["passed"] else "held"), {
        "reason": "No saved return."
    }


def observe(row):
    status, evidence = inspect(row)
    if row.state not in ("held", "rejected") and status != row.state:
        row.state = status
        row.save(update_fields=["state", "updated"])
    row.observations.create(state=status, evidence=evidence)
    return row.state


def base():
    return ClientReturn.objects.select_related(
        "request__run", "request__grant__revision__agent", "request__grant__application"
    )


def visible(ws, actor):
    return base().filter(
        request__grant__workspace=ws,
        request__grant__revision__agent__workspace=ws,
        request__grant__application__workspace=ws,
        request__run__workspace=ws,
        request__run__actor=actor,
    )


@transaction.atomic
def client(grant, operation, body):
    row = get_object_or_404(
        base().select_for_update(of=("self",)),
        request__grant=grant,
        request__request_id=identifier(body.get("request_id")),
    )
    state = observe(row)
    ready = state == "approved" and enabled(row.request.grant) and row.request.run.report["passed"]
    return {**summary(row), "receipt": payload(row) if operation == "pull" and ready else None}


def sign(row):
    return signing.dumps(identity(row), salt=SALT)


def confirm(row, signature):
    try:
        if not isinstance(signature, str) or signing.loads(
            signature, salt=SALT, max_age=300
        ) != identity(row):
            raise Stale()
    except (signing.BadSignature, ValueError, TypeError):
        raise Stale() from None


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def returns(request):
    ws, actor = owner(request)
    rows = visible(ws, actor)
    if request.method == "GET":
        key = request.query_params.get("id")
        if key is not None:
            check(key.isascii() and key.isdigit() and len(key) <= 19, "Pick a return.")
            return Response(detail(get_object_or_404(rows, pk=pk(int(key)))))
        return Response({"items": [summary(r) for r in rows.order_by("-updated")[:100]]})
    data = request.data
    check(isinstance(data, dict), "Select an approval.")
    op = data.get("op")
    with transaction.atomic():
        row = get_object_or_404(rows.select_for_update(of=("self",)), pk=pk(data.get("id")))
        if op == "verify":
            observe(row)
            return Response(detail(row))
        check(op in ("preview", "approve", "reject"), "Select an action.")
        check(
            enabled(row.request.grant) and row.request.run.report["passed"],
            "Only a checked result with active client access can be approved.",
        )
        if row.state not in ("review", "expired", "unknown") or (
            row.decision and row.expires > timezone.now()
        ):
            raise Stale("This decision is already recorded. Refresh the result.")
        if op != "preview":
            confirm(row, data.get("signature"))
        status = observe(row)
        if status not in ("review", "expired"):
            return Response(
                {
                    "detail": "The source changed, a return already exists or the reader is offline. Check the app."
                },
                status=409,
            )
        if op == "preview":
            return Response({**detail(row), "signature": sign(row)})
        row.decided = timezone.now()
        row.reviewer = actor
        reason = data.get("reason", "")
        check(
            isinstance(reason, str) and len(reason) <= 280,
            "Keep the review note under 281 characters.",
        )
        row.reason = reason.strip()
        row.state = "approved" if op == "approve" else "rejected"
        row.expires = row.decided + timedelta(minutes=30) if op == "approve" else None
        row.decision = (
            digest([identity(row), actor, row.decided.isoformat()]) if op == "approve" else ""
        )
        row.save()
        return Response(detail(row))
