"""Request-bound workflow reads and audited, local-only triage."""

from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from apps.connectors import actions
from apps.operations.models import WorkspaceEvent
from apps.verification.errors import Stale
from apps.workspaces.models import Workspace

from .models import Build, Watch


class ProviderError(APIException):
    status_code = 502


def managed(ws):
    return (
        not ws.sandbox
        and not ws.snapshot_at
        and ws.source == settings.RELAY_ACTIONS_SOURCE
        and bool(settings.RELAY_ACTIONS_SOURCE)
    )


def allowed(ws):
    return (
        [r for r in settings.RELAY_ACTIONS_REPOSITORIES if actions.valid(r)] if managed(ws) else []
    )


def credential(ws, repo):
    if managed(ws):
        if repo not in allowed(ws):
            raise PermissionDenied("Select a repository approved for this workspace.")
        if not settings.RELAY_ACTIONS_TOKEN:
            raise ProviderError("This workspace requires a GitHub Actions credential.")
        return settings.RELAY_ACTIONS_TOKEN
    return ""


def visible(ws):
    watches = ws.watches.filter(managed=managed(ws))
    if managed(ws):
        watches = watches.filter(repo__in=allowed(ws))
    return watches


def find(ws, pk):
    return get_object_or_404(Build.objects.select_related("watch"), pk=pk, watch__in=visible(ws))


@transaction.atomic
def persist(ws, actor, repo, rows, count, started):
    Workspace.objects.select_for_update().get(pk=ws.pk)
    monitor = visible(ws).filter(repo=repo).first()
    if not monitor:
        if ws.watches.count() >= 8:
            raise ValidationError({"detail": "This workspace already monitors eight repositories."})
        if ws.watches.filter(repo=repo).exists():
            raise Stale("The credential scope changed. Choose a separate workspace.")
        monitor = Watch.objects.create(workspace=ws, repo=repo, managed=managed(ws))
        WorkspaceEvent.objects.create(
            workspace=ws, actor=actor, action=f"Connected Actions · {repo}"
        )
    if monitor.synced and monitor.synced > started:
        return monitor
    for raw in rows:
        item = (
            Build.objects.select_for_update()
            .filter(watch=monitor, uid=raw["uid"], attempt=raw["attempt"])
            .first()
        )
        if not item:
            Build.objects.create(watch=monitor, **raw)
        elif raw["updated"] >= item.updated and any(getattr(item, k) != v for k, v in raw.items()):
            for field, value in raw.items():
                setattr(item, field, value)
            item.version += 1
            item.inspected = None
            item.jobs = []
            item.total_jobs = 0
            item.save()
    monitor.synced = started
    monitor.error = ""
    monitor.available = count
    monitor.save()
    return monitor


def sync(ws, actor, repo):
    if not actions.valid(repo):
        raise ValidationError({"detail": "Use a repository in owner/name format."})
    repo = repo.lower()
    if settings.RELAY_EXAMPLES:
        from examples.connected.fixtures import REPO, run_history

        if repo != REPO or repo not in allowed(ws):
            raise PermissionDenied("Only the sample repository is available in this workspace.")
        rows = run_history()
        return persist(ws, actor, repo, rows, len(rows), timezone.now())
    key = credential(ws, repo)
    started = timezone.now()
    try:
        rows, total = actions.read(repo, key)
    except actions.Failed as exc:
        visible(ws).filter(repo=repo, synced__lte=started).update(error=str(exc))
        raise ProviderError(str(exc)) from None
    return persist(ws, actor, repo, rows, total, started)


def inspect(ws, build):
    repo = build.watch.repo
    try:
        if settings.RELAY_EXAMPLES:
            from examples.connected.fixtures import jobs as example_jobs

            jobs = example_jobs(build.number, build.conclusion)
            count = len(jobs)
        else:
            jobs, count = actions.read(repo, credential(ws, repo), build)
    except actions.Failed as exc:
        raise ProviderError(str(exc)) from None
    if not Build.objects.filter(pk=build.pk, version=build.version, watch__in=visible(ws)).update(
        jobs=jobs, total_jobs=count, inspected=timezone.now()
    ):
        raise Stale("The attempt changed during this read. Refresh the list.")
    build.refresh_from_db()
    return build


@transaction.atomic
def review(ws, actor, build, data):
    case = Build.objects.select_for_update().get(pk=build.pk, watch__in=visible(ws))
    if type(data.get("version")) is not int or case.version != data["version"]:
        raise Stale("The workflow or review changed. Refresh to see the new version.")
    state = data.get("state")
    note = data.get("note")
    if (
        state not in ("investigating", "acknowledged", "resolved")
        or not isinstance(note, str)
        or not 1 <= len(note.strip()) <= 300
    ):
        raise ValidationError(
            {"detail": "Choose a review state and add a note of up to 300 characters."}
        )
    case.review = state
    case.reviewer = actor
    case.note = note.strip()
    case.version += 1
    case.save()
    WorkspaceEvent.objects.create(
        workspace=ws,
        actor=actor,
        action=f"Build #{case.number}.{case.attempt} · {case.watch.repo} · {state}",
    )
    return case
