"""Read an owner-only history without copying prompts, outputs or credential values."""

from django.db.models import CharField, F, Value
from django.db.models.functions import Concat

from apps.gateway.models import ClientReturn, ReturnRead
from apps.workflows.models import Execution

from .access import history_for
from .models import Experiment, PipelineRun


def timeline(ws, actor, group, query):
    items = []
    total = 0

    def include(
        category, rows, screen, parts, *, time="created", focus=None, prefix="", reference="pk"
    ):
        nonlocal total
        if group and group != category:
            return
        # Filter against the same description shown in the console.
        rows = rows.annotate(
            description=Concat(
                *[Value(p) if isinstance(p, str) else p for p in parts], output_field=CharField()
            )
        )
        if query.casefold() not in actor.casefold():
            rows = rows.filter(description__icontains=query)
        total += rows.count()
        for row in rows.order_by("-" + time, "-pk").values(reference, time, "description")[:300]:
            items.append(
                {
                    "actor": actor,
                    "created_at": row[time],
                    "action": row["description"],
                    "screen": screen,
                    "focus": focus or (prefix + str(row[reference]) if prefix else row[reference]),
                    "group": category,
                }
            )

    include(
        "runs",
        history_for(ws, actor),
        "traces",
        ["Run #", F("pk"), " · ", F("project"), " · ", F("model")],
    )
    include(
        "pipelines",
        PipelineRun.objects.filter(pipeline__workspace=ws, actor=actor),
        "pipelines",
        ["Started pipeline #", F("pk"), " · ", F("pipeline__name")],
    )
    include(
        "experiments",
        Experiment.objects.filter(dataset__workspace=ws, actor=actor),
        "experiments",
        ["Experiment #", F("pk"), " · ", F("dataset__name")],
    )
    include(
        "workflows",
        Execution.objects.filter(edition__workflow__workspace=ws, actor=actor),
        "flows",
        ["Workflow #", F("pk"), " · ", F("edition__name"), " · ", F("state")],
        time="updated",
        prefix="work-",
    )
    deliveries = ClientReturn.objects.filter(
        request__grant__workspace=ws, request__run__workspace=ws, request__run__actor=actor
    )
    include(
        "returns",
        deliveries,
        "approvals",
        [
            "Received client request · ",
            F("request__grant__target"),
            " · trace #",
            F("request__run_id"),
        ],
        prefix="return-",
    )
    for approved, word in [(True, "Approved"), (False, "Rejected")]:
        records = deliveries.filter(decided__isnull=False)
        decisions = records.exclude(decision="") if approved else records.filter(decision="")
        include(
            "returns",
            decisions,
            "approvals",
            [word + " client return #", F("pk"), " · ", F("request__grant__target")],
            time="decided",
            prefix="return-",
        )
    include(
        "returns",
        ReturnRead.objects.filter(delivery__in=deliveries),
        "approvals",
        ["Read client return #", F("delivery_id"), " · ", F("state")],
        prefix="return-",
        reference="delivery_id",
    )
    for label, time in [("Issued", "created"), ("Revoked", "revoked")]:
        grants = ws.grants.all() if time == "created" else ws.grants.filter(revoked__isnull=False)
        include(
            "access",
            grants,
            "team",
            [label + " ", F("kind"), " key #", F("pk"), " · ", F("name")],
            time=time,
            focus="clients",
        )
    return items, total
