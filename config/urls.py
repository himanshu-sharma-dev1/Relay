from django.conf import settings
from django.contrib import admin
from django.contrib.auth.views import LoginView, LogoutView
from django.http import JsonResponse
from django.urls import path

from apps.agents.credentials import gemini
from apps.agents.views import assistant
from apps.builds.views import builds
from apps.connectors.diagnostics import diagnose
from apps.console import imports, overview, plugins, pulse, studio, views
from apps.flows.views import flows
from apps.gateway import data_checks, otlp, service_checks
from apps.gateway.access import developer
from apps.gateway.examples import check_apps, invoice_review
from apps.gateway.examples import evidence as demo_evidence
from apps.gateway.live import live_traces
from apps.gateway.returns import returns
from apps.gateway.sessions import app_session
from apps.gateway.starter import download as download_starter
from apps.gateway.trials import trials
from apps.gateway.views import sdk
from apps.ingestion.views import Receive
from apps.operations import views as operations
from apps.projects.assessments import assessments
from apps.projects.datasets import datasets
from apps.projects.dialogues import dialogues
from apps.projects.experiments import experiments
from apps.projects.fielddesk import fielddesk
from apps.projects.home import home
from apps.projects.knowledge import knowledge
from apps.projects.observe import traces
from apps.projects.optimizer import optimizer
from apps.projects.pipelines import pipelines
from apps.projects.playground import playground
from apps.projects.registry import registry
from apps.projects.releases import releases
from apps.projects.starter import starter
from apps.projects.toolbox import tools
from apps.projects.views import projects
from apps.workflows.triggers import webhook
from apps.workflows.views import workflows
from apps.workspaces.personal import pair

urlpatterns = [
    path("api/v1/events/<slug:source>", Receive.as_view()),
    path("admin/", admin.site.urls),
    path(
        "health/",
        lambda request: JsonResponse(
            {"status": "ok", "profile": "examples"} if settings.RELAY_EXAMPLES else {"status": "ok"}
        ),
    ),
]

urlpatterns += [
    path("", views.index),
    path(
        "accounts/login/",
        LoginView.as_view(
            template_name="registration/login.html",
            extra_context={
                "personal": lambda: settings.RELAY_PERSONAL,
                "examples": lambda: settings.RELAY_EXAMPLES,
            },
        ),
    ),
    path("accounts/logout/", LogoutView.as_view()),
    path("accounts/pair/", pair),
    path("api/v1/demo/handoff", views.handoff),
    path("api/v1/demo/runs", views.start),
    path("api/v1/import", imports.upload),
    path("api/v1/assistant", assistant),
    path("api/v1/assistant/gemini", gemini),
    path("api/v1/builds", builds),
    path("api/v1/connection-checks", diagnose),
    path("api/v1/projects", projects),
    path("api/v1/workspace-home", home),
    path("api/v1/fielddesk", fielddesk),
    path("api/v1/registry", registry),
    path("api/v1/tools", tools),
    path("api/v1/playground", playground),
    path("api/v1/pipelines", pipelines),
    path("api/v1/traces", traces),
    path("api/v1/developer", developer),
    path("api/v1/developer/checks", data_checks.history),
    path("api/v1/developer/sources", service_checks.sources),
    path("api/v1/developer/starter", download_starter),
    path("api/v1/returns", returns),
    path("api/v1/return-trials", trials),
    path("api/v1/examples", check_apps),
    path("examples/invoice-review", invoice_review),
    path("api/v1/examples/evidence/<slug:lesson>", demo_evidence),
    path("api/v1/live-traces", live_traces),
    path("api/v1/app-session", app_session),
    path("api/v1/sdk/<slug:operation>", sdk),
    path("api/v1/otlp/v1/traces", otlp.traces),
    path("api/v1/datasets", datasets),
    path("api/v1/assessments", assessments),
    path("api/v1/dialogues", dialogues),
    path("api/v1/starter", starter),
    path("api/v1/releases", releases),
    path("api/v1/optimizer", optimizer),
    path("api/v1/experiments", experiments),
    path("api/v1/knowledge", knowledge),
    path("api/v1/flows", flows),
    path("api/v1/workflows", workflows),
    path("api/v1/workflows/intake", webhook),
    path("api/v1/pulse", pulse.pulse),
    path("api/v1/overview", overview.overview),
    path("api/v1/studio", studio.studio),
    path("api/v1/plugins", plugins.plugins),
    path("api/v1/plugins/examples/<slug:name>", plugins.example),
    path("api/v1/team", operations.team),
    path("api/v1/board", operations.incidents),
    path("api/v1/rules", operations.routing),
    path("api/v1/activity", operations.activity),
    path("api/v1/approvals", operations.approvals),
    path("api/v1/workspace", views.workspace),
    path("api/v1/outcomes", views.inbox),
    path("api/v1/incidents/<int:pk>", views.detail),
    path("api/v1/incidents/<int:pk>/<slug:operation>", views.action),
]
