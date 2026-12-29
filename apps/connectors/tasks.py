from datetime import timedelta
from time import monotonic

from celery import shared_task
from django.db import transaction
from django.utils import timezone

from apps.ingestion.models import Enquiry
from apps.verification.errors import Stale
from apps.verification.services import record

from .crm import adapter_name, lookup


def live():
    return Enquiry.objects.filter(workspace__sandbox=False, workspace__snapshot_at__isnull=True)


@shared_task
def scan():
    for pk in (
        live()
        .filter(next_check__lte=timezone.now())
        .order_by("next_check")
        .values_list("pk", flat=True)[:100]
    ):
        check.delay(pk)


def execute(pk, lease):
    row = live().select_related("workspace").get(pk=pk)
    started = monotonic()
    from apps.workflows import dispatch

    if row.run == dispatch.KIND:
        evidence = dispatch.checked(row.external_id)
        adapter = "n8n → CRM sandbox"
    else:
        evidence = lookup(row.workspace.source, row.external_id)
        adapter = adapter_name(row.workspace.source)
    duration = int((monotonic() - started) * 1000)
    with transaction.atomic():
        # A new delivery while the network read is in flight invalidates this lease.
        if live().select_for_update(of=("self",)).filter(pk=pk, next_check=lease).exists():
            return record(row, adapter=adapter, duration_ms=duration, **evidence)
    return None


@shared_task
def check(pk):
    lease = timezone.now() + timedelta(minutes=2)
    if live().filter(pk=pk, next_check__lte=timezone.now()).update(next_check=lease):
        execute(pk, lease)


def recheck(row, revision):
    """Use the same lease check for operator and scheduled reads."""
    lease = timezone.now() + timedelta(minutes=2)
    with transaction.atomic():
        locked = live().select_for_update(of=("self",)).get(pk=row.pk)
        current = locked.observations.last()
        if (current.revision if current else 0) != revision:
            raise Stale()
        locked.next_check = lease
        locked.save(update_fields=["next_check"])
    if not execute(row.pk, lease):
        raise Stale()
