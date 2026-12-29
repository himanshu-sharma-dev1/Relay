"""Immutable runnable instructions and an explicit published pointer."""

import re

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.verification.errors import Stale

from . import templates
from .access import owner
from .contracts import PROMPTS
from .knowledge import documents
from .models import AgentRevision
from .profiles import models, profile
from .sources import check

TOOLS = {
    "knowledge": "Search attached documents and provide citations",
    "builds": "Count recent GitHub Actions results",
    "queue": "Count outstanding Fielddesk requests",
    "orders": "Read a synthetic order reference in the input",
    "mcp_orders": "Look up a fictional parcel through the approved MCP server",
}


def get_revision(ws, key):
    check(type(key) is int and 0 < key < 2**63, "Choose a saved agent revision.")
    return get_object_or_404(
        AgentRevision.objects.select_related("agent"), pk=key, agent__workspace=ws
    )


def serialize(v):
    return {
        "id": v.pk,
        "version": v.version,
        "agent": v.agent_id,
        "name": v.agent.name,
        "project": v.agent.project,
        "prompt": v.prompt,
        "created": v.created,
        **v.config,
    }


def definition(ws, data):
    name = data.get("name")
    project = data.get("project")
    prompt = data.get("prompt")
    check(
        isinstance(name, str) and 1 <= len(name.strip()) <= 80,
        "Name your agent using up to 80 characters.",
    )
    check(isinstance(project, str) and project in PROMPTS, "Select a supported task.")
    check(
        isinstance(prompt, str) and prompt.strip() and len(prompt) <= 1200,
        "Enter up to 1,200 characters of instructions.",
    )
    tools = data.get("tools", [])
    check(
        isinstance(tools, list)
        and all(isinstance(k, str) and k in TOOLS for k in tools)
        and len(set(tools)) == len(tools),
        "Select only the available read tools.",
    )
    check(
        "mcp_orders" not in tools
        or ws.tool_approvals.filter(key="mcp_orders", enabled=True).exists(),
        "Discover and approve the parcel reader under Tools first.",
    )
    check(not {"orders", "mcp_orders"}.issubset(tools), "Choose one order reader for this version.")
    keys = data.get("fields", [])
    check(
        isinstance(keys, list)
        and len(keys) <= 6
        and all(
            isinstance(k, str)
            and re.fullmatch("[a-z][a-z0-9_]{0,31}", k)
            and k not in ("answer", "citation", "constructor", "prototype")
            for k in keys
        )
        and len(set(keys)) == len(keys),
        "Use up to six unique lowercase field names.",
    )
    check(project == "assistant" or not keys, "Only custom agents can define extra fields.")
    ids = data.get("documents", []) if "knowledge" in tools else []
    if "knowledge" in tools:
        check(bool(ids), "Choose at least one document.")
        documents(ws, ids)
    comment = data.get("note", "")
    check(isinstance(comment, str) and len(comment) <= 160, "Use a shorter version note.")
    return (
        name.strip(),
        project,
        prompt.strip(),
        {
            **profile(data),
            **templates.settings(data, prompt),
            "judge": data.get("judge") is True,
            "tools": tools,
            "documents": ids,
            "fields": keys,
            "note": comment,
        },
    )


@transaction.atomic
def save(ws, data):
    name, project, prompt, config = definition(ws, data)
    if data.get("agent") is None:
        agent = ws.custom_agents.create(name=name, project=project)
    else:
        key = data["agent"]
        check(type(key) is int and 0 < key < 2**63, "Choose a saved agent.")
        agent = get_object_or_404(ws.custom_agents.select_for_update(), pk=key)
        if agent.head != data.get("head"):
            raise Stale("A newer revision exists. Reload the latest one.")
        check(
            project == agent.project and name == agent.name,
            "Use Save copy to change the agent name or task.",
        )
        agent.head += 1
        agent.save(update_fields=["head", "updated"])
    return serialize(agent.versions.create(version=agent.head, prompt=prompt, config=config))


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def registry(request):
    ws, _ = owner(request)
    if request.method == "GET":
        agents = ws.custom_agents.prefetch_related("versions").order_by("-updated")[:80]
        return Response(
            {
                "models": models(),
                "tools": TOOLS,
                "prompts": PROMPTS,
                "agents": [
                    {
                        "id": a.pk,
                        "name": a.name,
                        "project": a.project,
                        "head": a.head,
                        "published": a.published_id,
                        "versions": [serialize(v) for v in a.versions.all()],
                    }
                    for a in agents
                ],
            }
        )
    data = request.data
    check(isinstance(data, dict), "Provide an agent definition.")
    if data.get("op") == "save":
        return Response(save(ws, data))
    check(data.get("op") in ("publish", "unpublish"), "Choose an agent action.")
    revision = get_revision(ws, data.get("revision"))
    check(
        data["op"] != "publish" or not hasattr(revision, "proposal"),
        "Publish optimizer candidates from their final held-out release check.",
    )
    agent = revision.agent
    agent.published = revision if data["op"] == "publish" else None
    agent.save(update_fields=["published", "updated"])
    return Response({"published": agent.published_id})
