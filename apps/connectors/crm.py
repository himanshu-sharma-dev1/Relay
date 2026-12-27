"""Read-only CRM boundary. A failed lookup must never count as an empty result."""

from datetime import datetime

import httpx
from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from .hubspot import deals


class Job(serializers.Serializer):
    job_id = serializers.CharField(max_length=100)
    enquiry_id = serializers.CharField(max_length=80)
    branch = serializers.CharField(max_length=80)
    owner = serializers.CharField(max_length=100, allow_null=True, allow_blank=True)


def lookup(source, key):
    unknown = {"jobs": [], "fresh": False, "complete": False}
    base = settings.RELAY_CRM_URLS.get(source)
    hubspot = bool(source and source == settings.RELAY_HUBSPOT_SOURCE)
    if not base and not hubspot:
        return unknown
    try:
        with httpx.Client(timeout=5, follow_redirects=False, trust_env=False) as client:
            if hubspot:
                rows = Job(data=deals(client, key), many=True)
                if not rows.is_valid():
                    return unknown
                return dict(jobs=rows.validated_data, fresh=True, complete=True)
            jobs = []
            cursor = ""
            for _ in range(10):
                response = client.get(
                    base.rstrip("/") + "/jobs", params={"enquiry_id": key, "cursor": cursor}
                )
                response.raise_for_status()
                data = response.json()
                if not isinstance(data, dict) or data.get("complete") is not True:
                    return unknown
                age = (timezone.now() - datetime.fromisoformat(data["as_of"])).total_seconds()
                rows = Job(data=data["jobs"], many=True)
                if not -5 <= age <= 60 or not rows.is_valid():
                    return unknown
                jobs.extend(row for row in rows.validated_data if row["enquiry_id"] == key)
                cursor = data.get("next_cursor")
                if not cursor:
                    return dict(jobs=jobs, fresh=True, complete=True)
    except (httpx.HTTPError, ValueError, TypeError, KeyError, OverflowError):
        return unknown
    return unknown
