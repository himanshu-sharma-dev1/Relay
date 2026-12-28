"""An observed attempt stays distinct from a later rerun of the same workflow."""

from django.db import models

from apps.workspaces.models import Workspace


class Watch(models.Model):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="watches")
    repo = models.CharField(max_length=142)
    managed = models.BooleanField(default=False)
    synced = models.DateTimeField(null=True)
    error = models.CharField(max_length=200, blank=True)
    available = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["workspace", "repo"], name="watch_once")]


class Build(models.Model):
    watch = models.ForeignKey(Watch, on_delete=models.CASCADE, related_name="builds")
    uid = models.PositiveBigIntegerField()
    number = models.PositiveIntegerField()
    attempt = models.PositiveIntegerField()
    workflow = models.CharField(max_length=110)
    sha = models.CharField(max_length=64)
    branch = models.CharField(max_length=150)
    event = models.CharField(max_length=50)
    state = models.CharField(max_length=40)
    conclusion = models.CharField(max_length=40, blank=True)
    created = models.DateTimeField()
    started = models.DateTimeField(null=True)
    updated = models.DateTimeField()
    jobs = models.JSONField(default=list)
    inspected = models.DateTimeField(null=True)
    total_jobs = models.PositiveIntegerField(default=0)
    review = models.CharField(max_length=30, default="new")
    reviewer = models.CharField(max_length=150, blank=True)
    note = models.CharField(max_length=300, blank=True)
    version = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["watch", "uid", "attempt"], name="one_build_attempt")
        ]
        indexes = [models.Index(fields=["watch", "-updated", "-attempt"])]
