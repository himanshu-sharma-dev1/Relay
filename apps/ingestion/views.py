import hashlib
import hmac
import time

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.workspaces.models import Workspace

from .services import accept


class Envelope(serializers.Serializer):
    schema_version = serializers.IntegerField(min_value=1, max_value=1)
    event_id = serializers.RegexField(r"^[\w.:-]+$", max_length=100)
    enquiry_id = serializers.RegexField(r"^[\w.:-]+$", max_length=80)
    branch = serializers.CharField(max_length=80)
    submitted_at = serializers.DateTimeField()
    attempt = serializers.ChoiceField(
        choices=["submitted", "success", "timeout", "error", "no_trigger"]
    )

    def validate_submitted_at(self, value):
        if (value - timezone.now()).total_seconds() > 60:
            raise serializers.ValidationError("Future submission")
        return value


class Receive(APIView):
    authentication_classes = []
    permission_classes = []

    def post(self, request, source):
        key = settings.RELAY_SOURCE_KEYS.get(source)
        stamp = request.headers.get("X-Relay-Time", "")
        if (
            not key
            or not stamp.isascii()
            or not stamp.isdigit()
            or len(stamp) > 12
            or abs(time.time() - int(stamp)) > 300
        ):
            return Response(status=403)
        body = request.body
        expected = hmac.new(key.encode(), stamp.encode() + b"." + body, "sha256").hexdigest()
        if not hmac.compare_digest(
            expected.encode(), request.headers.get("X-Relay-Signature", "").encode()
        ):
            return Response(status=403)
        workspace = Workspace.objects.filter(
            source=source, sandbox=False, snapshot_at__isnull=True
        ).first()
        if not workspace:
            return Response(status=403)
        event = Envelope(data=request.data)
        event.is_valid(raise_exception=True)
        receipt, new = accept(workspace, event.validated_data, hashlib.sha256(body).hexdigest())
        if receipt is None:
            return Response({"detail": "Conflicting delivery quarantined"}, status=409)
        return Response({"delivery": receipt.pk, "created": new}, status=201 if new else 200)
