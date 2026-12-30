"""Report only checks against the known loopback apps, without credentials or redirects."""

import httpx
from django.conf import settings
from django.http import Http404, HttpResponse
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.projects.access import owner
from apps.projects.demo_evidence import LESSONS, replay
from apps.projects.invoice_review import render

from .records import PORTS


def healthy(client, port, kind):
    path = "/health/" if kind == "workspace" else "/health"
    try:
        r = client.get(f"http://127.0.0.1:{port}" + path)
        return r.status_code == 200 and r.json() == (
            {"status": "ok", "profile": "examples"}
            if kind == "workspace"
            else {"service": "relay-connected-app", "kind": kind}
        )
    except (httpx.HTTPError, ValueError, RecursionError):
        return False


@api_view(["GET"])
@permission_classes([AllowAny])
def check_apps(request):
    owner(request)
    with httpx.Client(timeout=0.5, trust_env=False, follow_redirects=False) as client:
        ready = settings.RELAY_EXAMPLES or healthy(client, 1655, "workspace")
        return Response(
            {
                "ready": ready,
                "apps": [
                    key for key, port in PORTS.items() if ready and healthy(client, port, key)
                ],
            }
        )


@api_view(["GET"])
@permission_classes([AllowAny])
def evidence(request, lesson):
    owner(request)
    if not settings.RELAY_EXAMPLES or lesson not in LESSONS:
        raise Http404
    try:
        return Response({"results": replay(lesson)})
    except (OSError, ValueError, KeyError, TypeError):
        return Response(
            {"detail": "The example captures are unavailable. Check the release files."}, status=503
        )


@api_view(["GET"])
@permission_classes([AllowAny])
def invoice_review(request):
    owner(request)
    if not settings.RELAY_EXAMPLES:
        raise Http404
    try:
        return HttpResponse(render(), content_type="text/html; charset=utf-8")
    except (OSError, ValueError, KeyError, TypeError, IndexError):
        return HttpResponse(
            "Could not open the invoice challenge. Check the release files and reload.",
            status=503,
            content_type="text/plain",
        )
