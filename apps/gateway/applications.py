"""Application identity is explicit. A client may only be attached once."""

from django.db import transaction
from django.db.models import Max, Min
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from rest_framework.response import Response

from apps.projects.sources import check

from .models import TraceChange

ENVIRONMENTS = ("development", "test", "staging", "production")


def find(ws, pk):
    check(type(pk) is int and 0 < pk < 2**63, "Choose an application.")
    return get_object_or_404(ws.client_apps, pk=pk)


def register(ws, body):
    name = body.get("name")
    env = body.get("environment")
    check(
        isinstance(name, str) and name.isprintable() and 0 < len(name.strip()) <= 70,
        "Use a short application name.",
    )
    check(env in ENVIRONMENTS, "Choose an environment.")
    app, created = ws.client_apps.get_or_create(name=name.strip(), environment=env)
    check(created, "This application already exists in that environment.")
    return Response({"id": app.id})


@transaction.atomic
def attach(ws, body):
    app = find(ws, body.get("application"))
    pk = body.get("id")
    check(type(pk) is int and 0 < pk < 2**63, "Choose a client.")
    grant = get_object_or_404(ws.grants.select_for_update(), pk=pk)
    check(grant.application_id is None, "This client already belongs to an application.")
    grant.application = app
    grant.save(update_fields=["application"])
    TraceChange.objects.bulk_create(
        [TraceChange(trace_id=pk) for pk in grant.traces.values_list("pk", flat=True)]
    )
    return Response({"assigned": True})


def portfolio(ws):
    # Keep the one-to-many paths separate to avoid multiplying rows.
    grants = ws.grants.exclude(application=None).values("application_id")

    def first(**metrics):
        return {r.pop("application_id"): r for r in grants.annotate(**metrics)}

    requests = first(
        first_request=Min("requests__created"),
        first_read=Min(Coalesce("requests__first_read", "requests__read_at")),
    )
    traces = first(first_trace=Min("traces__created"))
    checks = first(first_check=Min("data_checks__created"), last_check=Max("data_checks__id"))
    keys = first(checked=Min("checked"), issued=Min("created"))
    return [
        dict(
            id=app.id,
            name=app.name,
            environment=app.environment,
            created=app.created,
            **keys.get(app.id, {}),
            **requests.get(app.id, {}),
            **traces.get(app.id, {}),
            **checks.get(app.id, {}),
        )
        for app in ws.client_apps.order_by("name", "environment")
    ]
