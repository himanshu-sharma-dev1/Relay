"""Read-only CRM boundary. Failed lookups are never evidence of absence."""

from datetime import datetime

import httpx
from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from .registry import adapter_name as adapter_name
from .registry import binding
from .sdk import MissingCredential, ReadRequest, ReadResult, Unavailable


class Job(serializers.Serializer):
    job_id = serializers.CharField(max_length=100)
    enquiry_id = serializers.CharField(max_length=80)
    branch = serializers.CharField(max_length=80)
    owner = serializers.CharField(max_length=100, allow_null=True, allow_blank=True)


def unknown(issue):
    return {"jobs": [], "fresh": False, "complete": False, "issue": issue}


def read_http(client, base, key):
    jobs = []
    cursor = ""
    oldest = None
    for _ in range(10):
        response = client.get(
            base.rstrip("/") + "/jobs", params={"enquiry_id": key, "cursor": cursor}
        )
        response.raise_for_status()
        data = response.json()
        if not isinstance(data, dict) or data.get("complete") is not True:
            return unknown("incomplete")
        timestamp = datetime.fromisoformat(data["as_of"])
        oldest = timestamp if oldest is None else min(oldest, timestamp)
        if (timestamp - timezone.now()).total_seconds() > 5:
            return unknown("stale")
        if not isinstance(data["jobs"], list) or len(data["jobs"]) > 500:
            return unknown("invalid")
        rows = Job(data=data["jobs"], many=True)
        if not rows.is_valid():
            return unknown("invalid")
        jobs.extend(row for row in rows.validated_data if row["enquiry_id"] == key)
        cursor = data.get("next_cursor")
        if cursor is None or cursor == "":
            if (timezone.now() - oldest).total_seconds() > 60:
                return unknown("stale")
            return dict(jobs=jobs, fresh=True, complete=True)
        if not isinstance(cursor, str) or len(cursor) > 512:
            return unknown("invalid")
    return unknown("incomplete")


def validate_read(result, key):
    if not isinstance(result, ReadResult):
        return unknown("invalid")
    if result.complete is not True:
        return unknown("incomplete")
    if not isinstance(result.as_of, datetime) or timezone.is_naive(result.as_of):
        return unknown("invalid")
    if not -5 <= (timezone.now() - result.as_of).total_seconds() <= 60:
        return unknown("stale")
    if not isinstance(result.jobs, list) or len(result.jobs) > 1000:
        return unknown("invalid")
    rows = Job(data=result.jobs, many=True)
    if not rows.is_valid() or any(r["enquiry_id"] != key for r in rows.validated_data):
        return unknown("invalid")
    return {"jobs": rows.validated_data, "fresh": True, "complete": True}


def lookup(source, key):
    adapter = binding(source)
    if adapter.key == "fielddesk":
        from apps.projects.handoffs import lookup_receipt

        return lookup_receipt(source, key)
    try:
        with httpx.Client(timeout=5, follow_redirects=False, trust_env=False) as client:
            if adapter.key == "http":
                return read_http(client, settings.RELAY_CRM_URLS[source], key)
            if adapter.plugin:
                result = adapter.plugin.read(ReadRequest(source=source, key=key, client=client))
            elif adapter.reader:
                if adapter.key == "hubspot" and not settings.RELAY_HUBSPOT_TOKEN:
                    return unknown("credentials")
                start = timezone.now()
                result = ReadResult(jobs=adapter.reader(client, key), as_of=start, complete=True)
            else:
                return unknown("configuration")
            return validate_read(result, key)
    except Unavailable:
        return unknown("unreachable")
    except MissingCredential:
        return unknown("credentials")
    except httpx.HTTPStatusError as exc:
        return unknown(
            {401: "credentials", 403: "permissions", 429: "rate_limited"}.get(
                exc.response.status_code, "provider"
            )
        )
    except httpx.TimeoutException:
        return unknown("timeout")
    except httpx.HTTPError:
        return unknown("unreachable")
    except (ValueError, TypeError, KeyError, OverflowError, AttributeError):
        return unknown("invalid")
    except Exception:
        if adapter.plugin:
            return unknown("plugin")
        raise
