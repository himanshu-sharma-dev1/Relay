"""Immutable graph editions and a durable record of every attempted operation."""

from django.db import models


class Workflow(models.Model):
    workspace = models.ForeignKey(
        "workspaces.Workspace", related_name="workflows", on_delete=models.CASCADE
    )
    name = models.CharField(max_length=80)
    head = models.PositiveIntegerField(default=0)


class Edition(models.Model):
    workflow = models.ForeignKey(Workflow, related_name="editions", on_delete=models.CASCADE)
    version = models.PositiveIntegerField()
    name = models.CharField(max_length=80)
    nodes = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workflow", "version"], name="workflow_edition")
        ]


class Trigger(models.Model):
    edition = models.ForeignKey(Edition, related_name="triggers", on_delete=models.CASCADE)
    actor = models.CharField(max_length=150)
    kind = models.CharField(max_length=12)
    digest = models.CharField(max_length=64, unique=True, null=True)
    seed = models.JSONField(default=dict)
    due = models.DateTimeField(null=True)
    active = models.BooleanField(default=True)
    created = models.DateTimeField(auto_now_add=True)


class Execution(models.Model):
    edition = models.ForeignKey(Edition, related_name="executions", on_delete=models.CASCADE)
    actor = models.CharField(max_length=150)
    trigger = models.ForeignKey(Trigger, null=True, on_delete=models.SET_NULL)
    key = models.CharField(max_length=120)
    correlation = models.CharField(max_length=64, unique=True)
    source = models.JSONField()
    fingerprint = models.CharField(max_length=64)
    state = models.CharField(max_length=20, default="ready")
    cursor = models.CharField(max_length=32)
    version = models.PositiveIntegerField(default=1)
    lease = models.DateTimeField(null=True)
    proposal = models.JSONField(default=dict)
    wake = models.DateTimeField(null=True)
    expires = models.DateTimeField(null=True)
    enquiry = models.OneToOneField("ingestion.Enquiry", null=True, on_delete=models.SET_NULL)
    created = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["edition", "actor", "key"], name="workflow_request")
        ]


class Attempt(models.Model):
    run = models.ForeignKey(Execution, related_name="attempts", on_delete=models.CASCADE)
    node = models.CharField(max_length=32)
    kind = models.CharField(max_length=24)
    action = models.CharField(max_length=24)
    status = models.CharField(max_length=20, default="started")
    output = models.JSONField(default=dict)
    trace = models.ForeignKey("projects.ProjectRun", null=True, on_delete=models.SET_NULL)
    pipeline = models.ForeignKey("projects.PipelineRun", null=True, on_delete=models.SET_NULL)
    created = models.DateTimeField(auto_now_add=True)
    finished = models.DateTimeField(null=True)
