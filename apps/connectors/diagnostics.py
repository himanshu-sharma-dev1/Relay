"""Explicit, owner-only connectivity checks. No prompts, workflow execution or data sync."""

import re
from time import monotonic

import httpx
from django.conf import settings
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.builds import services
from apps.investigations.providers import configured
from apps.projects import mcp_reads
from apps.projects.access import owner
from apps.projects.sources import check
from apps.workflows import dispatch

from . import actions


def gemini(ws):
    if settings.RELAY_EXAMPLES:
        return (
            "scripted",
            "Responses and token counts come from the practice fixtures. Google was not contacted.",
        )
    try:
        provider = configured()
    except (OSError, ValueError):
        return "unavailable", "Check the private provider settings."
    if not provider or provider.name != "Gemini" or not provider.key:
        return "missing", "Configure a Gemini key in Agent lab."
    model = provider.model
    if not re.fullmatch(r"gemini-[a-zA-Z0-9.-]{1,80}", model):
        return "unavailable", "Check the configured Gemini model name."
    try:
        reply = httpx.get(
            "https://generativelanguage.googleapis.com/v1beta/models/" + model,
            headers={"x-goog-api-key": provider.key},
            timeout=6,
            trust_env=False,
            follow_redirects=False,
        )
        if reply.status_code in (400, 401, 403):
            return (
                "denied",
                "Google declined the model lookup. Check key access and model settings.",
            )
        if reply.status_code == 429:
            return "limited", "Google rate-limited the model lookup. Try again later."
        if reply.status_code == 404:
            return "unavailable", "The configured model was not found for this account."
        if reply.status_code == 200:
            data = reply.json()
            if (
                isinstance(data, dict)
                and data.get("name") == "models/" + model
                and isinstance(data.get("supportedGenerationMethods"), list)
                and "generateContent" in data["supportedGenerationMethods"]
            ):
                return (
                    "reachable",
                    f"Google listed {model} for generation. Generation quota was not tested.",
                )
    except (httpx.HTTPError, ValueError, RecursionError):
        pass
    return "unavailable", "No matching model metadata. Check the network and configured model."


def github(ws):
    if settings.RELAY_EXAMPLES:
        return "scripted", "Builds come from recorded attempts. GitHub was not contacted."
    watch = services.visible(ws).order_by("repo").first()
    if not watch or not settings.RELAY_ACTIONS_TOKEN:
        return "missing", "Choose a repository with read access in Build monitor."
    try:
        runs, _ = actions.read(watch.repo, services.credential(ws, watch.repo))
    except actions.Failed:
        return (
            "unavailable",
            "Could not read the monitored repository. Check connectivity, Actions permissions and rate limits.",
        )
    return (
        "reachable",
        f"Read {len(runs)} recent attempts from the first monitored repository. Saved builds were unchanged.",
    )


def mcp(ws):
    try:
        schema = mcp_reads.discovery(ws)
    except mcp_reads.ReadError:
        return "unavailable", "The local MCP server did not return its expected read-only tool."
    if schema["approved"]:
        return "reachable", "The parcel tool matches its approved schema. No order was read."
    return "review", "The parcel reader is available. Inspect its current schema before using it."


def lab(ws):
    if not settings.RELAY_WORKFLOW_LAB:
        return (
            "disabled",
            "The synthetic dispatch lab is disabled in this workspace. Open Practice to check it.",
        )
    health = dispatch.check_lab()
    if health["n8n"] and health["crm"]:
        return "reachable", "n8n and the CRM answered health checks. No webhook was triggered."
    missing = " and ".join(k for k, ready in health.items() if not ready)
    return "unavailable", f"Local health check unavailable for {missing}. Start the workflow lab."


READERS = {"gemini": gemini, "github": github, "mcp": mcp, "lab": lab}


@api_view(["POST"])
@permission_classes([AllowAny])
@csrf_protect
def diagnose(request):
    ws, _ = owner(request)
    body = request.data
    check(
        isinstance(body, dict)
        and set(body) == {"service", "op"}
        and body["op"] == "check"
        and isinstance(body["service"], str)
        and body["service"] in READERS,
        "Choose a workspace service.",
    )
    service = body["service"]
    begin = monotonic()
    state, message = READERS[service](ws)
    response = Response(
        {
            "service": service,
            "state": state,
            "message": message,
            "ms": round((monotonic() - begin) * 1000),
            "checked": timezone.now(),
        }
    )
    response["Cache-Control"] = "no-store"
    return response
