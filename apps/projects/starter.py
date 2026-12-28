"""One explicit, local setup for an empty agent studio. No runs or publications."""

from django.db import transaction
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.verification.errors import Stale
from apps.workspaces.models import Workspace

from . import datasets, knowledge, pipelines, registry
from .access import owner
from .sources import check

HANDBOOK = """Fielddesk training handbook
Transit damage. For a damaged parcel, Dispatch collects a photo and the order ID. Report damage within five days of delivery.
Late deliveries. Ask for the order reference. Escalate to Dispatch after seven working days.
Duplicate charges. Billing reviews a duplicate payment within two business days. Ask for the invoice reference. Never promise a refund.
Account access. Access can share the password reset link. Never request credentials."""

CASES = [
    {
        "name": "Transit damage",
        "text": "My parcel arrived damaged yesterday. What should I provide?",
        "expect": {"team": "Dispatch"},
        "contains": "photo",
    },
    {
        "name": "Duplicate payment",
        "text": "How do I report a duplicate charge on my invoice?",
        "expect": {"team": "Billing"},
        "contains": "invoice",
    },
]


@api_view(["POST"])
@permission_classes([AllowAny])
@csrf_protect
@transaction.atomic
def starter(request):
    ws, _ = owner(request)
    check(
        isinstance(request.data, dict) and request.data.get("op") == "install",
        "Choose Install sample project.",
    )
    ws = Workspace.objects.select_for_update().get(pk=ws.pk)
    if ws.custom_agents.exists():
        raise Stale("Agent studio already contains a project. Open it to continue.")
    doc = ws.reference_docs.create(
        title="Fielddesk handbook", text=HANDBOOK, pieces=knowledge.split_text(HANDBOOK)
    )
    base = {"project": "assistant", "tools": ["knowledge"], "documents": [doc.pk]}
    reviewer = registry.save(
        ws,
        {
            **base,
            "name": "Policy reviewer",
            "fields": ["verdict"],
            "prompt": "Check prior_output against the handbook and the original request. Explain any omission or unsupported promise. Set verdict to ALLOW only when the routing, guidance and deadlines are correct. Otherwise use HOLD.",
        },
    )
    copilot = {**base, "name": "Fielddesk copilot", "fields": ["team"]}
    first = registry.save(
        ws,
        {
            **copilot,
            "prompt": "Use the handbook to answer the customer and name the responsible team.",
            "note": "Baseline",
        },
    )
    second = registry.save(
        ws,
        {
            **copilot,
            "head": 1,
            "agent": first["agent"],
            "prompt": "Give a two-sentence reply from the handbook. Start with the immediate next step and include the exact reporting or review deadline if given. Never guarantee a refund or claim to have done anything. Return the exact team name Dispatch, Billing, Access or Unknown.",
            "note": "Request an action, a deadline and a specific team.",
        },
    )
    ws.evaluation_sets.create(
        name="Fielddesk routing",
        project="assistant",
        cases=[datasets.validate_case(ws, "assistant", row, i) for i, row in enumerate(CASES, 1)],
    )
    pipelines.save(
        ws,
        {
            "name": "Draft and check a parcel reply",
            "steps": [
                {"revision": second["id"], "review": True},
                {"revision": reviewer["id"], "gate": "verdict", "equals": "ALLOW"},
            ],
        },
    )
    return Response({"revision": second["id"]})
