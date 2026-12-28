from django.db import models


class ProjectRun(models.Model):
    workspace = models.ForeignKey(
        "workspaces.Workspace", on_delete=models.CASCADE, related_name="project_runs"
    )
    actor = models.CharField(max_length=150)
    project = models.CharField(max_length=20)
    watch = models.ForeignKey("builds.Watch", on_delete=models.CASCADE, null=True)
    source = models.CharField(max_length=100)
    signature = models.CharField(max_length=64)
    model = models.CharField(max_length=120)
    prompt = models.TextField()
    report = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-pk"]
        indexes = [models.Index(fields=["workspace", "actor", "-id"])]
