"""Short-lived, local console pairing for the explicitly enabled personal profile."""

from django.conf import settings
from django.contrib.auth import get_user_model, login
from django.core import signing
from django.db import transaction
from django.http import Http404, JsonResponse
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_POST

ACTOR = "local-operator"
SALT = "relay.personal.pair.v1"


def marker(user):
    return [user.pk, user.username, user.last_login.isoformat() if user.last_login else None]


def ticket(user):
    if not settings.RELAY_PERSONAL or user.username != ACTOR or user.has_usable_password():
        raise ValueError("Enable the personal profile first.")
    return signing.dumps(marker(user), salt=SALT)


@require_POST
@csrf_protect
@transaction.atomic
def pair(request):
    if (
        not settings.RELAY_PERSONAL
        or settings.DEMO
        or request.META.get("REMOTE_ADDR") != "127.0.0.1"
        or request.get_host().split(":")[0] != "127.0.0.1"
    ):
        raise Http404()
    user = (
        get_user_model()
        .objects.select_for_update()
        .filter(username=ACTOR, is_active=True, is_staff=False, is_superuser=False)
        .first()
    )
    try:
        payload = signing.loads(request.POST.get("ticket", ""), salt=SALT, max_age=90)
    except signing.BadSignature:
        payload = None
    if not user or user.has_usable_password() or payload != marker(user):
        return JsonResponse(
            {"detail": "Link expired or already used. Open the local launcher again."}, status=403
        )
    # Django updates last_login inside this transaction, invalidating the link.
    login(request, user, backend="django.contrib.auth.backends.ModelBackend")
    return JsonResponse({"ok": True})
