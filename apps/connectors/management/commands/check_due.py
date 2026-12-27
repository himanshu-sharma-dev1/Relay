from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.connectors.tasks import check
from apps.ingestion.models import Enquiry


class Command(BaseCommand):
    help = "Process one batch of due CRM reads locally without a broker"

    def handle(self, **kwargs):
        ids = list(
            Enquiry.objects.filter(
                workspace__sandbox=False, next_check__lte=timezone.now()
            ).values_list("pk", flat=True)[:100]
        )
        for pk in ids:
            check(pk)
        self.stdout.write(f"Checked {len(ids)} due enquiries")
