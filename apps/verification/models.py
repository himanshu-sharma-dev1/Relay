from django.db import models

from apps.ingestion.models import Enquiry


class Observation(models.Model):
    enquiry = models.ForeignKey(Enquiry, on_delete=models.CASCADE, related_name="observations")
    captured_at = models.DateTimeField(auto_now_add=True)
    jobs = models.JSONField()
    complete = models.BooleanField()
    fresh = models.BooleanField()
    status = models.CharField(max_length=16)
    adapter = models.CharField(max_length=40, blank=True)
    issue = models.CharField(max_length=32, blank=True)
    duration_ms = models.PositiveIntegerField(null=True)
    reason = models.CharField(max_length=255)
    revision = models.PositiveIntegerField()
    rule_version = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["enquiry", "revision"], name="unique_revision")
        ]
        ordering = ["revision"]


class SandboxSnapshot(models.Model):
    enquiry = models.OneToOneField(Enquiry, on_delete=models.CASCADE, related_name="snapshot")
    jobs = models.JSONField()
    complete = models.BooleanField(default=True)
    fresh = models.BooleanField(default=True)
    # A frozen clock keeps prerecorded scenarios reproducible.
    age_seconds = models.PositiveIntegerField()
    missing_key = models.BooleanField(default=False)
