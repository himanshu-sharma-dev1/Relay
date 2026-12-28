from django.db import models

from apps.workspaces.models import Workspace


class RoutingRule(models.Model):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="rules")
    name = models.CharField(max_length=70)
    branch = models.CharField(max_length=80, blank=True)
    outcome = models.CharField(max_length=16)
    priority = models.CharField(max_length=16)
    owner = models.CharField(max_length=150, blank=True)
    minutes = models.PositiveIntegerField()
    tag = models.CharField(max_length=32, blank=True)
    enabled = models.BooleanField(default=True)
    version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(fields=["workspace", "name"], name="rule_per_workspace")
        ]


class WorkspaceEvent(models.Model):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="events")
    actor = models.CharField(max_length=150)
    action = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-pk"]
