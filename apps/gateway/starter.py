"""Assemble small local SDK kits from fixed repository assets only."""

import io
import json
import zipfile

from django.conf import settings
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.projects.access import owner
from apps.projects.sources import check

PACKAGES = {
    "python": (
        "Python 3.10 or later",
        "python3 start.py",
        [
            "pyproject.toml",
            *[
                f"relay_sdk/{name}.py"
                for name in (
                    "__init__",
                    "client",
                    "tracing",
                    "middleware",
                    "gemini",
                    "langchain",
                    "mcp_server",
                )
            ],
        ],
    ),
    "node": ("Node.js 22 or later", "node start.mjs", ["index.mjs", "index.d.mts"]),
}


def archive(language, application):
    root = settings.BASE_DIR / "clients"
    runtime, command, files = PACKAGES[language]
    practice = settings.RELAY_EXAMPLES
    port = settings.RELAY_EXAMPLE_PORT if practice else 1654
    manifest = {"version": 1, "application": application, "port": port, "practice": practice}
    profile = (
        "Practice uses scripted responses and simulated costs."
        if practice
        else "This kit targets the private workspace."
    )
    provider = (
        "This practice run is scripted."
        if practice
        else "Invocation sends the inspected text and agent context to hosted Gemini and may incur charges."
    )
    guide = (root / "starter" / "README.md").read_text()
    for name, value in dict(
        runtime=runtime, cmd=command, profile=profile, provider=provider, **manifest
    ).items():
        guide = guide.replace("{{" + name + "}}", str(value))
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as output:
        output.writestr("README.md", guide)
        output.writestr("relay.json", json.dumps(manifest, indent=2) + "\n")
        entry = command.split()[1]
        output.writestr(entry, (root / "starter" / entry).read_bytes())
        for relative in files:
            output.writestr(relative, (root / language / relative).read_bytes())
    return stream.getvalue()


@api_view(["GET"])
@permission_classes([AllowAny])
def download(request):
    ws, _ = owner(request)
    language = request.query_params.get("language")
    check(language in PACKAGES, "Choose Python or Node.js.")
    key = request.query_params.get("application", "")
    check(
        key.isascii() and key.isdigit() and len(key) <= 19 and 0 < int(key) < 2**63,
        "Choose an application.",
    )
    app = get_object_or_404(ws.client_apps, pk=int(key))
    try:
        data = archive(language, app.pk)
    except OSError:
        return Response(
            {"detail": "The SDK source files are unavailable. Use the integration guide."},
            status=503,
        )
    response = HttpResponse(data, content_type="application/zip")
    response["Cache-Control"] = "private, no-store"
    response["Content-Disposition"] = f'attachment; filename="relay-{language}-{app.pk}.zip"'
    return response
