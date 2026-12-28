from django.db import models


class Grant(models.Model):
    workspace = models.ForeignKey(
        "workspaces.Workspace", related_name="grants", on_delete=models.CASCADE
    )
    name = models.CharField(max_length=70)
    kind = models.CharField(max_length=20)
    digest = models.CharField(max_length=64, unique=True)
    revision = models.ForeignKey("projects.AgentRevision", on_delete=models.CASCADE, null=True)
    created = models.DateTimeField(auto_now_add=True)
    revoked = models.DateTimeField(null=True)
    last_used = models.DateTimeField(null=True)


class Invocation(models.Model):
    grant = models.ForeignKey(Grant, on_delete=models.CASCADE, related_name="requests")
    request_id = models.CharField(max_length=96)
    fingerprint = models.CharField(max_length=64)
    reads = models.PositiveIntegerField(default=0)
    replays = models.PositiveIntegerField(default=0)
    read_at = models.DateTimeField(null=True)
    run = models.OneToOneField("projects.ProjectRun", on_delete=models.CASCADE, null=True)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["grant", "request_id"], name="invocation_per_grant")
        ]


class ExternalTrace(models.Model):
    grant = models.ForeignKey(Grant, on_delete=models.CASCADE, related_name="traces")
    trace_id = models.CharField(max_length=96)
    payload = models.JSONField()
    fragments = models.JSONField(default=dict)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["grant", "trace_id"], name="trace_per_grant")
        ]
        ordering = ["-id"]
