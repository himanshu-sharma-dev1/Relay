"""A library of editable playbooks, immutable revisions and reviewed runs."""

from django.db import models

from apps.ingestion.models import Enquiry
from apps.workspaces.models import Workspace


class Flow(models.Model):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="flows")
    version = models.PositiveIntegerField(default=1)
    name = models.CharField(max_length=70)
    updated_at = models.DateTimeField(auto_now=True)


class Revision(models.Model):
    flow = models.ForeignKey(Flow, on_delete=models.CASCADE, related_name="revisions")
    version = models.PositiveIntegerField()
    name = models.CharField(max_length=70)
    actor = models.CharField(max_length=150)
    graph = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["flow", "version"], name="one_playbook_revision")
        ]


class Execution(models.Model):
    enquiry = models.ForeignKey(Enquiry, on_delete=models.CASCADE, related_name="flow_runs")
    request = models.UUIDField(unique=True)
    name = models.CharField(max_length=70)
    actor = models.CharField(max_length=150)
    graph = models.JSONField()
    steps = models.JSONField()
    revision = models.PositiveIntegerField()
    effects = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)
