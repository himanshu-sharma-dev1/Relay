"""An operator can test a fixed lab or a known external ID, never submit a URL."""

from time import monotonic

import httpx
from django.conf import settings
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.connectors.catalog import catalog
from apps.connectors.crm import adapter_name, lookup
from apps.operations.models import WorkspaceEvent

from .views import scope

LAB = (("n8n", "http://127.0.0.1:5679/healthz"), ("CRM simulator", "http://127.0.0.1:8766/health"))


def check_lab(*, personal=False):
    targets = LAB + (("Relay lab", "http://127.0.0.1:8765/health/"),) if personal else LAB
    items = []
    with httpx.Client(timeout=2, trust_env=False, follow_redirects=False) as client:
        for name, url in targets:
            started = monotonic()
            try:
                reachable = client.get(url).status_code == 200
            except httpx.HTTPError:
                reachable = False
            items.append(
                {
                    "name": name,
                    "status": "reachable" if reachable else "unavailable",
                    "ms": int((monotonic() - started) * 1000),
                }
            )
    return items


def probe(ws, data):
    pk = data.get("id")
    if type(pk) is not int or not 0 < pk < 2**63:
        raise ValidationError({"detail": "Choose an existing enquiry."})
    row = get_object_or_404(ws.enquiry_set, pk=pk)
    start = monotonic()
    result = lookup(ws.source, row.external_id)
    unique = {j["job_id"]: j for j in result["jobs"]}
    conflict = any(unique[j["job_id"]] != j for j in result["jobs"])
    complete = result["fresh"] and result["complete"] and not conflict
    return [
        {
            "name": adapter_name(ws.source),
            "status": "complete" if complete else result.get("issue", "conflict"),
            "records": len(unique) if complete else None,
            "ms": int((monotonic() - start) * 1000),
        }
    ]


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def plugins(request):
    ws, role, actor = scope(request)
    options = catalog(ws, role)
    if request.method == "GET":
        return Response(options)
    operation = request.data.get("operation") if isinstance(request.data, dict) else None
    if operation == "local" and any(e["action"] == "local" for e in options["entries"]):
        from apps.projects.access import owner

        owner(request)
        items = check_lab(personal=True)
    elif operation == "lab" and options["action"] == "lab" and settings.DEMO and ws.sandbox:
        items = check_lab()
    elif operation == "probe" and options["action"] == "probe":
        items = probe(ws, request.data)
    else:
        raise PermissionDenied()
    WorkspaceEvent.objects.create(
        workspace=ws,
        actor=actor,
        action="Connection check · "
        + ", ".join(item["name"] + " " + item["status"] for item in items),
    )
    return Response({"items": items, "at": timezone.now()})


@api_view(["GET"])
@permission_classes([AllowAny])
def example(request, name):
    from django.http import FileResponse, Http404

    scope(request)
    filename = {"n8n": "n8n.json", "plugin": "local_feed.py", "cases": "lead_cases.json"}.get(name)
    if not filename:
        raise Http404
    return FileResponse(
        (settings.BASE_DIR / "examples" / filename).open("rb"),
        as_attachment=True,
        filename=filename,
        content_type="application/octet-stream",
    )
