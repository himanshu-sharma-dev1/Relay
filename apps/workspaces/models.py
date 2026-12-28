from django.conf import settings
from django.db import models


class Workspace(models.Model):
    name = models.CharField(max_length=100)
    sandbox = models.BooleanField(default=False)
    training = models.BooleanField(default=False)
    snapshot_at = models.DateTimeField(null=True, blank=True)
    source = models.CharField(max_length=64, unique=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(training=False)
                | models.Q(sandbox=True, snapshot_at__isnull=True),
                name="training_requires_sandbox",
            )
        ]

    @property
    def synthetic(self):
        return self.sandbox and self.training != settings.DEMO

    def __str__(self):
        return self.name


class Membership(models.Model):
    class Role(models.TextChoices):
        MANAGER = "manager"
        VIEWER = "viewer"
        OPERATOR = "operator"
        REVIEWER = "reviewer"

    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    active = models.BooleanField(default=True)
    version = models.PositiveIntegerField(default=1)
    role = models.CharField(max_length=16, choices=Role.choices)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workspace", "user"], name="one_workspace_role")
        ]
