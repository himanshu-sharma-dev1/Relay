"""Pin selected events and compile upper bounds without spending a model call."""

import re
from uuid import uuid4

from django.conf import settings
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from apps.projects import registry, sources
from apps.projects.observe import budget
from apps.projects.pipelines import pk
from apps.projects.sources import check, digest
from apps.verification.errors import Stale

from .models import Execution
from .schema import READS, short


def normalize(ws, edition, seed):
    kind = edition.nodes[0]["kind"]
    check(isinstance(seed, dict), "Provide a workflow input.")
    if kind == "fielddesk":
        key = seed.get("event")
        data = sources.read(key)
        sources.ensure_unchanged(ws, key, data)
        return {
            "text": data["text"],
            "reference": "",
            "priority": "normal",
            "event": key,
            "project": data["project"],
        }
    if kind == "incident":
        row = get_object_or_404(
            ws.enquiry_set.select_related("incident"),
            pk=pk(seed.get("event")),
            incident__isnull=False,
        )
        latest = row.observations.last()
        return {
            "text": f"{row.branch} handoff · {row.incident.status}",
            "reference": "",
            "priority": row.incident.priority,
            "event": row.pk,
            "revision": row.incident.version,
            "observation": latest.revision if latest else None,
        }
    check(
        set(seed) <= {"text", "reference", "priority"},
        "Only text, reference and priority are accepted.",
    )
    text = seed.get("text", "")
    reference = seed.get("reference", "")
    priority = seed.get("priority", "normal")
    check(short(text, 6000), "Provide up to 6,000 characters of text.")
    check(
        isinstance(reference, str) and (not reference or re.fullmatch("PKG-[0-9]{3}", reference)),
        "Use PKG-104 or another sample parcel ID.",
    )
    check(priority in ("low", "normal", "high", "urgent"), "Select a priority.")
    return {"text": text, "reference": reference, "priority": priority, "event": ""}


def recheck(ws, run):
    if run.edition.nodes[0]["kind"] in ("fielddesk", "incident"):
        try:
            fresh = normalize(ws, run.edition, run.source)
        except (Http404, ValidationError, OSError):
            fresh = None
        if fresh != run.source:
            raise Stale("This source changed. Inspect a new execution.")


def plan(ws, edition, seed):
    source = normalize(ws, edition, seed)
    reads = calls = 0
    steps = []
    target = []
    for node in edition.nodes:
        k, config = node["kind"], node["config"]
        count = 0
        tools = int(k in READS)
        if k == "gemini":
            count = 1 + int(config.get("judge", False))
        elif k == "agent":
            version = registry.get_revision(ws, config["revision"])
            count = 1 + int(version.config["judge"])
            tools = len(version.config["tools"])
        elif k == "pipeline":
            pipeline = get_object_or_404(ws.agent_pipelines, pk=config["pipeline"])
            count = sum(1 + int(n["judge"]) for n in pipeline.steps)
            tools = sum(
                len(registry.get_revision(ws, n["revision"]).config["tools"])
                for n in pipeline.steps
            )
        elif k in ("batch", "parallel"):
            tools = len(config["references"])
        elif k == "receipt":
            tools = 1
        elif k == "n8n":
            target.append("n8n → synthetic East desk CRM")
        calls += count
        reads += tools
        steps.append({"key": node["key"], "calls": count, "reads": tools})
    return {
        "source": source,
        "signature": digest([edition.pk, edition.nodes, source]),
        "reads": reads,
        "calls": calls,
        "steps": steps,
        "targets": target,
        "reviews": [n["key"] for n in edition.nodes if n["kind"] == "review"],
        "budget": budget(),
        "enabled": not target or settings.RELAY_WORKFLOW_LAB,
    }


def new_run(edition, actor, key, source, trigger=None):
    check(
        isinstance(key, str) and re.fullmatch(r"[a-zA-Z0-9_.:-]{1,96}", key),
        "Use one stable request ID.",
    )
    fingerprint = digest(source)
    run, created = Execution.objects.get_or_create(
        edition=edition,
        actor=actor,
        key=f"t{trigger.pk}:" + key if trigger else key,
        defaults={
            "source": source,
            "trigger": trigger,
            "correlation": "LAB-" + uuid4().hex[:18],
            "fingerprint": fingerprint,
            "cursor": edition.nodes[0]["key"],
        },
    )
    if run.fingerprint != fingerprint or run.trigger_id != (trigger.pk if trigger else None):
        raise Stale("This request ID already refers to different work.")
    return run, created
