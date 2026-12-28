"""Read an owner-only history without copying prompts, outputs or credential values."""

from django.db.models import CharField, F, Value
from django.db.models.functions import Concat

from .access import history_for
from .models import Experiment, PipelineRun


def timeline(ws, actor, group, query):
    items = []
    total = 0

    def include(category, rows, screen, parts, *, time="created", focus=None):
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
        for row in rows.order_by("-" + time, "-pk").values("pk", time, "description")[:300]:
            items.append(
                {
                    "actor": actor,
                    "created_at": row[time],
                    "action": row["description"],
                    "screen": screen,
                    "focus": focus or row["pk"],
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
