from django.db import models
from django.utils import timezone

from apps.ingestion.models import Enquiry


class Incident(models.Model):
    enquiry = models.OneToOneField(Enquiry, on_delete=models.CASCADE, related_name="incident")
    owner = models.CharField(max_length=150, blank=True)
    status = models.CharField(max_length=16)
    updated_at = models.DateTimeField(auto_now=True)
    opened_at = models.DateTimeField(default=timezone.now)
    acknowledged_at = models.DateTimeField(null=True)
    due_at = models.DateTimeField(null=True, db_index=True)
    snoozed_until = models.DateTimeField(null=True)
    priority = models.CharField(max_length=16, default="normal")
    phase = models.CharField(max_length=16, default="open")
    version = models.PositiveIntegerField(default=1)
    tag = models.CharField(max_length=32, blank=True)
    rule_id = models.PositiveBigIntegerField(null=True)


class Activity(models.Model):
    enquiry = models.ForeignKey(Enquiry, on_delete=models.CASCADE, related_name="activity")
    actor = models.CharField(max_length=150)
    action = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["pk"]
