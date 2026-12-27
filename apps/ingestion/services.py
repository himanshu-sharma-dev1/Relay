from django.db import transaction
from django.utils import timezone

from .models import Conflict, Delivery, Enquiry


@transaction.atomic
def accept(workspace, data, digest):
    # Lock an existing parent even when neither unique child exists yet.
    type(workspace).objects.select_for_update().get(pk=workspace.pk)
    event_id = data["event_id"]
    old = Delivery.objects.filter(workspace=workspace, event_id=event_id).first()
    if old:
        if old.digest == digest:
            return old, False
        Conflict.objects.create(workspace=workspace, event_id=event_id, digest=digest)
        return None, False
    enquiry, created = Enquiry.objects.get_or_create(
        workspace=workspace,
        external_id=data["enquiry_id"],
        defaults=dict(
            branch=data["branch"], submitted_at=data["submitted_at"], next_check=timezone.now()
        ),
    )
    if not created and (
        enquiry.branch != data["branch"] or enquiry.submitted_at != data["submitted_at"]
    ):
        Conflict.objects.create(workspace=workspace, event_id=event_id, digest=digest)
        return None, False
    if not created:
        enquiry.next_check = timezone.now()
        enquiry.save(update_fields=["next_check"])
    return Delivery.objects.create(
        workspace=workspace,
        enquiry=enquiry,
        event_id=event_id,
        digest=digest,
        attempt=data["attempt"],
    ), True
