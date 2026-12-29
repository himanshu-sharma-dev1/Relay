"""Compare current human labels with one completed rubric per run."""

from .models import Assessment, Optimization


def summarize(label, events):
    row = dict(label=label, calls=0, unavailable=0, priced=0, usd=0, input=0, output=0, metered=0)
    for usage, success in events:
        row["calls"] += 1
        row["unavailable"] += int(not success)
        if usage.get("usd") is not None:
            row["priced"] += 1
            row["usd"] += usage["usd"]
        if usage.get("input") is not None and usage.get("output") is not None:
            row["metered"] += 1
            row["input"] += usage["input"]
            row["output"] += usage["output"]
    row["usd"] = round(row["usd"], 9)
    return row


def report(ws, actor, history):
    cards = Assessment.objects.filter(run__in=history, actor=actor).exclude(mode="rules")
    proposals = Optimization.objects.filter(source__dataset__workspace=ws, actor=actor).exclude(
        model=""
    )
    selections = ws.tool_events.filter(tool="Choose read", actor=actor)
    calls = [
        summarize(
            "Rubric & pair judgments",
            ((u, s == "complete") for u, s in cards.values_list("usage", "status").iterator()),
        ),
        summarize(
            "Saved prompt proposals",
            ((u, True) for u in proposals.values_list("usage", flat=True).iterator()),
        ),
        summarize(
            "Tool choices",
            ((u, s == "ready") for u, s in selections.values_list("usage", "status").iterator()),
        ),
    ]
    seen = set()
    misses = []
    rated = cards.filter(mode="judge", status="complete", run__review__isnull=False).order_by("-id")
    for run, scores, rating in rated.values_list(
        "run_id", "scores", "run__review__rating"
    ).iterator():
        if run in seen:
            continue
        seen.add(run)
        positive = (
            not scores["unsupported"]
            and min(scores[k] for k in ("grounding", "relevance", "completeness")) >= 4
        )
        if positive != (rating == "good"):
            misses.append(run)
    return {
        "calls": calls,
        "agreement": {
            "compared": len(seen),
            "agree": len(seen) - len(misses),
            "misses": misses[:12],
        },
    }
