from django.db import models

from apps.workspaces.models import Workspace


class Enquiry(models.Model):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE)
    external_id = models.CharField(max_length=80)
    branch = models.CharField(max_length=80)
    submitted_at = models.DateTimeField()
    received_at = models.DateTimeField(auto_now_add=True)
    next_check = models.DateTimeField(null=True, db_index=True)
    run = models.CharField(max_length=50, blank=True)
    scenario = models.CharField(max_length=80, blank=True)
    # Bind a local request to its original content without duplicating the text.
    source_digest = models.CharField(max_length=64, blank=True, default="")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workspace", "external_id"], name="source_enquiry_key")
        ]


class Delivery(models.Model):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE)
    enquiry = models.ForeignKey(Enquiry, on_delete=models.CASCADE, related_name="deliveries")
    event_id = models.CharField(max_length=100)
    digest = models.CharField(max_length=64)
    attempt = models.CharField(max_length=24)
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workspace", "event_id"], name="source_delivery_key")
        ]


class Conflict(models.Model):
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE)
    event_id = models.CharField(max_length=100)
    digest = models.CharField(max_length=64)
    recorded_at = models.DateTimeField(auto_now_add=True)
