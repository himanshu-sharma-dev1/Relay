import json
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.ingestion.models import Delivery, Enquiry

from .models import SandboxSnapshot
from .services import inspect_snapshot


def fixtures():
    return json.loads((settings.BASE_DIR / "examples/lead_cases.json").read_text())["cases"]


@transaction.atomic
def seed(workspace):
    if not workspace.synthetic:
        raise ValueError("Only synthetic workspaces can be seeded")
    for i, item in enumerate(fixtures()):
        key = f"ENQ-{1040 + i}"
        materialize(workspace, item, key, run=workspace.source, digest="fixture")


def materialize(workspace, item, key, *, run, digest):
    if not workspace.synthetic:
        raise ValueError("Only synthetic workspaces can receive simulated cases")
    row = Enquiry.objects.create(
        workspace=workspace,
        external_id=key,
        branch=item["branch"],
        submitted_at=timezone.now() - timedelta(seconds=item["age_seconds"]),
        run=run,
        scenario=item["case_id"],
    )
    Delivery.objects.create(
        workspace=workspace,
        enquiry=row,
        event_id=key,
        digest=digest,
        attempt=item["attempt"],
    )
    jobs = [
        {**j, "enquiry_id": key if j["enquiry_id"] == item["enquiry_id"] else "OTHER"}
        for j in item["jobs"]
    ]
    SandboxSnapshot.objects.create(
        enquiry=row,
        jobs=jobs,
        age_seconds=item["age_seconds"],
        fresh=item["fresh"],
        complete=item["complete"],
        missing_key=not item["enquiry_id"],
    )
    inspect_snapshot(row)
