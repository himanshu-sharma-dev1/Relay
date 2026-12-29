"""Local owner only. Public demos and multi-user servers never handle setup requests."""

from django.conf import settings
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.console.views import scope
from apps.investigations.gemini import check_key, write_key
from apps.investigations.providers import Unavailable, reserve
from apps.workspaces.personal import ACTOR


@api_view(["POST"])
@permission_classes([AllowAny])
@csrf_protect
def gemini(request):
    if (
        settings.RELAY_EXAMPLES
        or not settings.RELAY_PERSONAL
        or settings.DEMO
        or request.META.get("REMOTE_ADDR") != "127.0.0.1"
        or request.get_host().split(":")[0] != "127.0.0.1"
    ):
        raise PermissionDenied()
    _, role, actor = scope(request)
    if role != "manager" or actor != ACTOR or not isinstance(request.data, dict):
        raise PermissionDenied()
    key = request.data.get("key")
    try:
        reserve()
        tokens = check_key(key)
        write_key(settings.BASE_DIR / ".relay-personal" / "gemini.key", key)
    except Unavailable as error:
        raise ValidationError({"detail": str(error)}) from None
    except OSError:
        raise ValidationError({"detail": "Private settings could not be saved."}) from None
    return Response({"model": settings.RELAY_GEMINI_MODEL, "tokens": tokens})
