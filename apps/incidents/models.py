from django.db import models

from apps.ingestion.models import Enquiry


class Incident(models.Model):
    enquiry = models.OneToOneField(Enquiry, on_delete=models.CASCADE, related_name="incident")
    owner = models.CharField(max_length=150, blank=True)
    status = models.CharField(max_length=16)
    updated_at = models.DateTimeField(auto_now=True)


class Activity(models.Model):
    enquiry = models.ForeignKey(Enquiry, on_delete=models.CASCADE, related_name="activity")
    actor = models.CharField(max_length=150)
    action = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["pk"]
