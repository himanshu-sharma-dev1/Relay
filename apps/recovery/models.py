from django.conf import settings
from django.db import models

from apps.verification.models import Observation


class Plan(models.Model):
    observation = models.ForeignKey(Observation, on_delete=models.CASCADE, related_name="plans")
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    proposer = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    proposed_by = models.CharField(max_length=150)
    target = models.CharField(max_length=100)
    new_owner = models.CharField(max_length=80)
    state = models.CharField(max_length=24, default="proposed")
    reviewed_by = models.CharField(max_length=150, blank=True)
    reason = models.CharField(max_length=200, blank=True)
