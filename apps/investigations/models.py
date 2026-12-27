from django.db import models

from apps.verification.models import Observation


class Report(models.Model):
    observation = models.ForeignKey(Observation, on_delete=models.CASCADE, related_name="reports")
    created_at = models.DateTimeField(auto_now_add=True)
    actor = models.CharField(max_length=150)
    payload = models.JSONField()
    duration_ms = models.PositiveIntegerField()
    prompt_version = models.PositiveSmallIntegerField(default=1)
