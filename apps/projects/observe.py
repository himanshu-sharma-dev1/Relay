"""Run ledger for the private workspace. Ratings never change evidence or issue actions."""

from django.conf import settings
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.agents.views import catalog
from apps.investigations.models import DailyCalls

from . import calibration, related
from .access import focused_run, history_for, owner, task_history
from .models import Review
from .sources import check
from .views import serialize


def budget():
    day = timezone.localdate()
    calls = DailyCalls.objects.filter(day=day).values_list("calls", flat=True).first() or 0
    return {"day": day, "used": calls, "limit": settings.RELAY_AI_DAILY_LIMIT}


def annotated(run):
    review = getattr(run, "review", None)
    detail = (
        {"note": review.note, "rating": review.rating, "updated": review.updated}
        if review
        else None
    )
    return {**serialize(run), "review": detail}


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def traces(request):
    ws, actor = owner(request)
    history = history_for(ws, actor)
    if request.method == "GET":
        if request.query_params.get("lens") == "quality":
            return Response(calibration.report(ws, actor, history))
        history = task_history(request, history).select_related("review")
        focused = focused_run(request, history)
        page = list(history[:250])
        records = page + ([focused] if focused else [])
        return Response(
            {
                "budget": budget(),
                "total": history.count(),
                "focused": annotated(focused) if focused else None,
                "runs": [annotated(r) for r in page],
                "links": related.for_runs(ws, actor, records),
                "investigations": catalog(ws, actor, {})["history"],
            }
        )
    body = request.data
    check(isinstance(body, dict) and body.get("op") == "review", "Choose a review action.")
    rid = body.get("run")
    check(type(rid) is int and 0 < rid < 2**63, "Choose a run.")
    run = get_object_or_404(history, pk=rid)
    rating = body.get("rating")
    note = body.get("note", "")
    check(rating in ("good", "needs_work", "flagged", "unreviewed"), "Choose a rating.")
    check(isinstance(note, str) and len(note) <= 1200, "Use up to 1,200 characters.")
    if rating == "unreviewed":
        Review.objects.filter(run=run).delete()
    else:
        Review.objects.update_or_create(run=run, defaults={"rating": rating, "note": note.strip()})
    return Response({"saved": True})
