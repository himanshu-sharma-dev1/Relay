from django.db import models

from apps.workspaces.models import Workspace


class Investigation(models.Model):
    workspace = models.ForeignKey(
        Workspace, on_delete=models.CASCADE, related_name="investigations"
    )
    watch = models.ForeignKey(
        "builds.Watch", on_delete=models.CASCADE, null=True, related_name="investigations"
    )
    actor = models.CharField(max_length=150)
    intent = models.CharField(max_length=30)
    payload = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-pk"]
        indexes = [models.Index(fields=["workspace", "actor", "-id"])]
