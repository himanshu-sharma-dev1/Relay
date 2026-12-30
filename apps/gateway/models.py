from django.db import models
from django.utils import timezone


class Application(models.Model):
    workspace = models.ForeignKey(
        "workspaces.Workspace", related_name="client_apps", on_delete=models.CASCADE
    )
    name = models.CharField(max_length=70)
    environment = models.CharField(max_length=16)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["workspace", "name", "environment"], name="application_per_environment"
            )
        ]


class Grant(models.Model):
    application = models.ForeignKey(
        Application, null=True, related_name="grants", on_delete=models.CASCADE
    )
    checked = models.DateTimeField(null=True)
    target = models.CharField(max_length=16, default="")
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
    correlation_id = models.CharField(max_length=96, default="")
    session_id = models.CharField(max_length=96, default="")
    first_read = models.DateTimeField(null=True)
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
    invocation = models.ForeignKey(
        Invocation, null=True, related_name="reported_traces", on_delete=models.SET_NULL
    )
    session_id = models.CharField(max_length=96, default="", db_index=True)
    correlation_id = models.CharField(max_length=96, default="", db_index=True)
    payload = models.JSONField()
    fragments = models.JSONField(default=dict)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["grant", "trace_id"], name="trace_per_grant")
        ]
        ordering = ["-id"]


class TraceChange(models.Model):
    """One cursor entry for each new trace or late fragment, without duplicating its payload."""

    trace = models.ForeignKey(ExternalTrace, related_name="changes", on_delete=models.CASCADE)
    created = models.DateTimeField(auto_now_add=True)


class ClientReturn(models.Model):
    """A source revision waiting for a human decision and a separate application receipt."""

    request = models.OneToOneField(Invocation, on_delete=models.CASCADE, related_name="delivery")
    source_id = models.CharField(max_length=72)
    source_version = models.PositiveIntegerField()
    source_digest = models.CharField(max_length=64)
    state = models.CharField(max_length=16)
    reviewer = models.CharField(max_length=150, default="")
    decided = models.DateTimeField(null=True)
    expires = models.DateTimeField(null=True)
    decision = models.CharField(max_length=64, default="")
    reason = models.CharField(max_length=280, default="")
    created = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)

    @property
    def effective_state(self):
        """A read-only view. Passing a deadline is not an observation of the client."""
        if self.state == "approved" and self.expires and self.expires <= timezone.now():
            return "expired"
        return self.state


class ReturnRead(models.Model):
    delivery = models.ForeignKey(
        ClientReturn, related_name="observations", on_delete=models.CASCADE
    )
    state = models.CharField(max_length=16)
    evidence = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)


class DataCheck(models.Model):
    """Field verdicts only. Raw reference, output and destination values are transient."""

    grant = models.ForeignKey(Grant, on_delete=models.CASCADE, related_name="data_checks")
    request_id = models.CharField(max_length=96)
    trace = models.ForeignKey(ExternalTrace, null=True, on_delete=models.SET_NULL)
    fingerprint = models.CharField(max_length=64)
    fields = models.JSONField()
    observed = models.JSONField(null=True)
    observation_digest = models.CharField(max_length=64, default="")
    created = models.DateTimeField(auto_now_add=True)
    reported = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["grant", "request_id"], name="data_check_per_grant")
        ]
