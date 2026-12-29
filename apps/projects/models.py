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
    retained_input = models.JSONField(null=True)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-pk"]
        indexes = [models.Index(fields=["workspace", "actor", "-id"])]


class Document(models.Model):
    workspace = models.ForeignKey(
        "workspaces.Workspace", on_delete=models.CASCADE, related_name="reference_docs"
    )
    title = models.CharField(max_length=120)
    text = models.TextField()
    pieces = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)
    archived = models.BooleanField(default=False)


class Agent(models.Model):
    workspace = models.ForeignKey(
        "workspaces.Workspace", on_delete=models.CASCADE, related_name="custom_agents"
    )
    name = models.CharField(max_length=80)
    project = models.CharField(max_length=20)
    head = models.PositiveIntegerField(default=1)
    published = models.ForeignKey(
        "AgentRevision", on_delete=models.SET_NULL, null=True, related_name="+"
    )
    updated = models.DateTimeField(auto_now=True)


class AgentRevision(models.Model):
    agent = models.ForeignKey(Agent, on_delete=models.CASCADE, related_name="versions")
    version = models.PositiveIntegerField()
    prompt = models.TextField()
    config = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-version"]
        constraints = [
            models.UniqueConstraint(fields=["agent", "version"], name="one_agent_revision")
        ]


class Review(models.Model):
    run = models.OneToOneField(ProjectRun, related_name="review", on_delete=models.CASCADE)
    rating = models.CharField(max_length=16)
    note = models.TextField(blank=True)
    updated = models.DateTimeField(auto_now=True)


class Dataset(models.Model):
    workspace = models.ForeignKey(
        "workspaces.Workspace", on_delete=models.CASCADE, related_name="evaluation_sets"
    )
    name = models.CharField(max_length=90)
    project = models.CharField(max_length=20)
    cases = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)


class Experiment(models.Model):
    rescored_from = models.ForeignKey(
        "self", null=True, on_delete=models.SET_NULL, related_name="+"
    )
    dataset = models.ForeignKey(Dataset, on_delete=models.CASCADE, related_name="experiments")
    actor = models.CharField(max_length=150)
    baseline = models.ForeignKey(AgentRevision, on_delete=models.CASCADE, related_name="+")
    candidate = models.ForeignKey(
        AgentRevision, on_delete=models.CASCADE, related_name="+", null=True
    )
    cells = models.JSONField(default=list)
    signatures = models.JSONField()
    lease = models.DateTimeField(null=True)
    created = models.DateTimeField(auto_now_add=True)

    @property
    def versions(self):
        return [self.baseline, self.candidate] if self.candidate_id else [self.baseline]

    @property
    def complete(self):
        return len(self.cells) == len(self.signatures)


class Pipeline(models.Model):
    workspace = models.ForeignKey(
        "workspaces.Workspace", on_delete=models.CASCADE, related_name="agent_pipelines"
    )
    name = models.CharField(max_length=96)
    steps = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)


class PipelineRun(models.Model):
    pipeline = models.ForeignKey(Pipeline, on_delete=models.CASCADE, related_name="attempts")
    actor = models.CharField(max_length=150)
    text = models.TextField()
    signatures = models.JSONField()
    state = models.CharField(max_length=20, default="ready")
    runs = models.JSONField(default=list)
    version = models.PositiveIntegerField(default=1)
    events = models.JSONField(default=list)
    lease = models.DateTimeField(null=True)
    created = models.DateTimeField(auto_now_add=True)


class Conversation(models.Model):
    parent = models.ForeignKey(
        "self", null=True, related_name="branches", on_delete=models.SET_NULL
    )
    inherited = models.JSONField(default=list)
    revision = models.ForeignKey(
        AgentRevision, on_delete=models.CASCADE, related_name="conversations"
    )
    actor = models.CharField(max_length=150)
    title = models.CharField(max_length=120)
    archived = models.BooleanField(default=False)
    updated = models.DateTimeField(auto_now=True)


class Exchange(models.Model):
    conversation = models.ForeignKey(
        Conversation, on_delete=models.CASCADE, related_name="exchanges"
    )
    question = models.TextField()
    run = models.OneToOneField(ProjectRun, on_delete=models.CASCADE, related_name="exchange")
    memory = models.PositiveSmallIntegerField(default=0)


class ExperimentRelease(models.Model):
    rolled_back = models.DateTimeField(null=True)
    rollback_actor = models.CharField(max_length=150, default="")
    experiment = models.ForeignKey(Experiment, on_delete=models.CASCADE, related_name="releases")
    previous = models.PositiveIntegerField(null=True)
    limits = models.JSONField()
    verdict = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)


class ToolEvent(models.Model):
    workspace = models.ForeignKey(
        "workspaces.Workspace", on_delete=models.CASCADE, related_name="tool_events"
    )
    actor = models.CharField(max_length=150)
    tool = models.CharField(max_length=50)
    status = models.CharField(max_length=20)
    ms = models.FloatField()
    usage = models.JSONField(default=dict)
    created = models.DateTimeField(auto_now_add=True)


class ToolConsent(models.Model):
    workspace = models.ForeignKey(
        "workspaces.Workspace", on_delete=models.CASCADE, related_name="tool_approvals"
    )
    key = models.CharField(max_length=50)
    schema = models.JSONField()
    approved = models.DateTimeField(auto_now=True)
    actor = models.CharField(max_length=150)
    enabled = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workspace", "key"], name="approved_read_per_workspace")
        ]


class Assessment(models.Model):
    run = models.ForeignKey(ProjectRun, related_name="assessments", on_delete=models.CASCADE)
    other = models.ForeignKey(ProjectRun, null=True, related_name="+", on_delete=models.CASCADE)
    actor = models.CharField(max_length=150)
    mode = models.CharField(max_length=18)
    version = models.PositiveIntegerField(default=1)
    status = models.CharField(max_length=30)
    dimensions = models.JSONField()
    scores = models.JSONField(default=dict)
    usage = models.JSONField(default=dict)
    model = models.CharField(max_length=120, default="")
    target = models.JSONField(default=dict)
    created = models.DateTimeField(auto_now_add=True)


class Optimization(models.Model):
    source = models.ForeignKey(Experiment, related_name="optimizations", on_delete=models.CASCADE)
    validation = models.ForeignKey(Dataset, related_name="+", on_delete=models.CASCADE)
    holdout = models.ForeignKey(Dataset, related_name="+", on_delete=models.CASCADE)
    actor = models.CharField(max_length=150)
    proposals = models.JSONField()
    model = models.CharField(max_length=120, default="")
    usage = models.JSONField(default=dict)
    created = models.DateTimeField(auto_now_add=True)


class Candidate(models.Model):
    batch = models.ForeignKey(Optimization, related_name="candidates", on_delete=models.CASCADE)
    position = models.PositiveSmallIntegerField()
    revision = models.OneToOneField(
        AgentRevision, related_name="proposal", on_delete=models.CASCADE
    )
    validation = models.OneToOneField(
        Experiment, null=True, related_name="validation_for", on_delete=models.SET_NULL
    )
    holdout = models.OneToOneField(
        Experiment, null=True, related_name="holdout_for", on_delete=models.SET_NULL
    )
    declined = models.CharField(max_length=280, default="")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["batch", "position"], name="one_save_per_proposal")
        ]
