from django.db.models import OuterRef, Subquery, Value
from django.db.models.functions import Coalesce

from apps.ingestion.models import Delivery

from .models import Observation


def rows_with_outcome(ws):
    last = Observation.objects.filter(enquiry_id=OuterRef("pk")).order_by("-revision")
    return ws.enquiry_set.annotate(
        outcome=Coalesce(Subquery(last.values("status")[:1]), Value("pending")),
        verdict=Coalesce(Subquery(last.values("reason")[:1]), Value("Waiting for first check.")),
        version=Coalesce(Subquery(last.values("revision")[:1]), Value(0)),
        checked=Subquery(last.values("captured_at")[:1]),
        transport=Subquery(
            Delivery.objects.filter(enquiry_id=OuterRef("pk")).order_by("-pk").values("attempt")[:1]
        ),
    )
