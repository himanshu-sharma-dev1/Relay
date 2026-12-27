from datetime import timedelta

from celery import shared_task
from django.db import transaction
from django.utils import timezone

from apps.ingestion.models import Enquiry
from apps.verification.services import record

from .crm import lookup


@shared_task
def scan():
    for pk in (
        Enquiry.objects.filter(workspace__sandbox=False, next_check__lte=timezone.now())
        .order_by("next_check")
        .values_list("pk", flat=True)[:100]
    ):
        check.delay(pk)


@shared_task
def check(pk):
    lease = timezone.now() + timedelta(minutes=2)
    claimed = Enquiry.objects.filter(
        pk=pk, workspace__sandbox=False, next_check__lte=timezone.now()
    ).update(next_check=lease)
    if not claimed:
        return
    row = Enquiry.objects.select_related("workspace").get(pk=pk)
    evidence = lookup(row.workspace.source, row.external_id)
    with transaction.atomic():
        # A new delivery during the HTTP request invalidates this worker's lease.
        if Enquiry.objects.select_for_update().filter(pk=pk, next_check=lease).exists():
            record(row, **evidence)
