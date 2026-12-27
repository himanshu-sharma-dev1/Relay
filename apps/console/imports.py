"""Compare a pair of historical extracts in a session-scoped workspace."""

import csv
from collections import defaultdict
from datetime import datetime
from io import StringIO
from uuid import uuid4

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.ingestion.models import Enquiry
from apps.verification.services import record
from apps.workspaces.models import Workspace


def enabled():
    return settings.DEMO and settings.RELAY_LOCAL_IMPORT


def invalid(message):
    raise ValidationError({"detail": message})


def timestamp(value):
    try:
        result = datetime.fromisoformat(value)
        if timezone.is_aware(result) and result <= timezone.now():
            return result
    except (TypeError, ValueError, OverflowError):
        pass
    invalid("Use a past ISO timestamp including the time zone, such as 2025-04-02T12:00:00Z.")


def parse(value, columns, limit):
    if not isinstance(value, str) or len(value) > 60000 or "\x00" in value:
        invalid("Each CSV must contain at most 60,000 characters.")
    try:
        reader = csv.reader(StringIO(value.removeprefix("\ufeff")), strict=True)
        if next(reader, []) != columns:
            invalid("Expected the header " + ",".join(columns))
        rows = {}
        for number, cells in enumerate(reader, start=2):
            if not cells:
                continue
            cells = [v.strip() for v in cells]
            if (
                len(cells) != len(columns)
                or cells[0] in rows
                or any(
                    len(v) > (100 if k in ("job_id", "owner") else 80) or (not v and k != "owner")
                    for k, v in zip(columns, cells, strict=True)
                )
            ):
                invalid(f"Invalid fields or repeated {columns[0]} on row {number}.")
            rows[cells[0]] = dict(zip(columns, cells, strict=True))
            if len(rows) > limit:
                invalid(f"Too many rows. The limit for {columns[0]} is {limit}.")
        return rows
    except csv.Error:
        invalid("Invalid CSV quoting.")


def compare(data):
    if not isinstance(data, dict) or data.get("complete") is not True:
        invalid("Confirm the CRM export covers all enquiries at the specified time.")
    cutoff = timestamp(data.get("asOf"))
    enquiries = parse(data.get("source"), ["enquiry_id", "branch", "submitted_at"], 200)
    if not enquiries:
        invalid("Include at least one enquiry.")
    jobs = parse(data.get("crm"), ["job_id", "enquiry_id", "branch", "owner"], 500)
    grouped = defaultdict(list)
    for job in jobs.values():
        if job["enquiry_id"] not in enquiries:
            invalid("Every CRM row must reference an enquiry in this export.")
        grouped[job["enquiry_id"]].append(job)
    ws = Workspace.objects.create(
        source="csv-" + uuid4().hex, name="CSV audit · " + cutoff.isoformat()
    )
    for item in enquiries.values():
        key = item["enquiry_id"]
        submitted = timestamp(item["submitted_at"])
        if submitted > cutoff:
            invalid("An enquiry is newer than the CRM export.")
        row = Enquiry.objects.create(
            workspace=ws, external_id=key, branch=item["branch"], submitted_at=submitted, run="csv"
        )
        record(
            row,
            jobs=grouped[key],
            fresh=True,
            complete=True,
            age_seconds=(cutoff - submitted).total_seconds(),
        )
    Enquiry.objects.filter(workspace=ws).update(next_check=None)
    return ws


@api_view(["POST"])
@permission_classes([AllowAny])
@csrf_protect
@transaction.atomic
def upload(request):
    if not enabled():
        raise PermissionDenied()
    previous = request.session.get("csv")
    if request.data == {"discard": True}:
        if previous:
            Workspace.objects.filter(pk=previous, source__startswith="csv-", sandbox=False).delete()
            del request.session["csv"]
        return Response({"discarded": True})
    if previous:
        invalid("Remove the previous import before comparing another pair.")
    ws = compare(request.data)
    request.session["csv"] = ws.pk
    return Response({"count": ws.enquiry_set.count()}, status=201)
