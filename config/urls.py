from django.contrib import admin
from django.http import JsonResponse
from django.urls import path

from apps.ingestion.views import Receive

urlpatterns = [
    path("api/v1/events/<slug:source>", Receive.as_view()),
    path("admin/", admin.site.urls),
    path("health/", lambda request: JsonResponse({"status": "ok"})),
]
