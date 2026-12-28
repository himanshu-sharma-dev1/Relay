from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.ingestion.models import Enquiry
from apps.verification.errors import Stale

from .models import Activity, Incident


@transaction.atomic
def triage(row, revision, actor, operation, text=None):
    row = Enquiry.objects.select_for_update().get(pk=row.pk)
    obs = row.observations.last()
    if not obs or obs.revision != revision:
        raise Stale()
    if operation == "note":
        if not isinstance(text, str) or not 1 <= len(text.strip()) <= 200:
            raise ValidationError({"detail": "Write a note of up to 200 characters."})
        action = f"Note · {text.strip()}"
    else:
        case = Incident.objects.select_for_update().filter(enquiry=row, status="open").first()
        if not case:
            raise Stale()
        if case.owner and case.owner != actor:
            raise PermissionDenied("This enquiry belongs to another operator.")
        owner = actor if operation == "assign" else ""
        if case.owner == owner:
            return
        case.owner = owner
        case.version += 1
        case.save()
        action = "Assigned incident to self" if owner else "Released incident"
    Activity.objects.create(enquiry=row, actor=actor, action=action)
