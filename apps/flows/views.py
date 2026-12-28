"""Scoped access to the playbook library, preview and manual execution."""

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.console.views import scope
from apps.operations.models import WorkspaceEvent
from apps.operations.routing import operators
from apps.verification.errors import Stale
from apps.verification.selectors import rows_with_outcome
from apps.workspaces.models import Workspace

from .engine import preview, run
from .models import Execution, Flow, Revision
from .rehearsal import rehearse
from .schema import check, compile_graph, positive


def item(record, full=False):
    data = {
        "id": record.pk,
        "name": record.name,
        "case": record.enquiry_id,
        "key": record.enquiry.external_id,
        "actor": record.actor,
        "effects": record.effects,
        "revision": record.revision,
        "created": record.created_at,
    }
    if full:
        data.update(steps=record.steps, graph=record.graph)
    return data


def library(ws, params):
    history = Execution.objects.filter(enquiry__workspace=ws).select_related("enquiry")
    if "run" in params:
        return item(get_object_or_404(history, pk=positive(params["run"])), True)
    if "id" in params:
        flow = get_object_or_404(ws.flows, pk=positive(params["id"]))
        version = positive(params.get("version", flow.version))
        rev = get_object_or_404(flow.revisions, version=version)
        return {
            "name": rev.name,
            "graph": rev.graph,
            "version": rev.version,
            "actor": rev.actor,
            "created": rev.created_at,
            "id": flow.pk,
            "head": flow.version,
        }
    matches = rows_with_outcome(ws).order_by("-pk")
    if params.get("q"):
        matches = matches.filter(external_id__icontains=params["q"][:80])
    cases = [
        {
            "id": r.pk,
            "key": r.external_id,
            "status": r.outcome,
            "scenario": r.scenario,
            "branch": r.branch,
        }
        for r in matches[:200]
    ]
    return {
        "cases": cases,
        "operators": operators(ws),
        "flows": list(
            ws.flows.order_by("-updated_at").values("id", "name", "version", "updated_at")[:100]
        ),
        "runs": [item(x) for x in history.defer("steps", "graph").order_by("-pk")[:50]],
    }


@transaction.atomic
def save(ws, actor, data, plan):
    Workspace.objects.select_for_update().get(pk=ws.pk)
    if data.get("id") is not None:
        flow = get_object_or_404(ws.flows.select_for_update(), pk=positive(data["id"]))
        if flow.version != positive(data.get("version")):
            raise Stale("This flow was edited. Open its latest version or save a separate copy.")
        flow.version += 1
        flow.name = plan.name
        flow.save()
    else:
        check(
            ws.flows.count() < 100, "Library limit reached. Save a new version of an existing flow."
        )
        flow = Flow.objects.create(workspace=ws, name=plan.name)
    Revision.objects.create(
        flow=flow, actor=actor, version=flow.version, name=plan.name, graph=plan.graph
    )
    WorkspaceEvent.objects.create(
        workspace=ws, actor=actor, action=f"Saved flow · {flow.name} · v{flow.version}"
    )
    return {"id": flow.pk, "name": flow.name, "version": flow.version}


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def flows(request):
    ws, role, actor = scope(request)
    if request.method == "GET":
        return Response(library(ws, request.query_params))
    data = request.data
    check(isinstance(data, dict), "Send a flow definition.")
    writable = role not in ("viewer", "snapshot")
    op = data.get("op")
    if not writable and op not in ("preview", "rehearse"):
        raise PermissionDenied()
    check(op in ("save", "preview", "run", "rehearse"), "Choose save, preview, rehearse or run.")
    plan = compile_graph(data)
    if op == "rehearse":
        return Response(rehearse(ws, actor, plan, data))
    if op == "save":
        return Response(save(ws, actor, data, plan))
    row_id = positive(data.get("case"))
    if op == "preview":
        return Response(preview(ws, actor, row_id, plan, writable))
    return Response(run(ws, actor, row_id, plan, data.get("ticket")))
