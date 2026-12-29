from django.conf import settings
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.verification.studio import create_case, describe, store_suite, suite_id
from apps.verification.suites import Case, Pack, builtins, preview, run, validate

from .views import scope


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def studio(request):
    ws, role, actor = scope(request)
    if request.method == "GET":
        entries = list(ws.suites.defer("pack").order_by("-updated_at", "-id"))
        result = {"pack": builtins(), "saved": [describe(s) for s in entries]}
        if settings.RELAY_PERSONAL and entries:
            target = request.query_params.get("suite")
            selected = (
                next((e for e in entries if str(e.pk) == target), None) if target else entries[0]
            )
            if selected:
                result["selected"] = {**describe(selected), "pack": selected.pack}
        return Response(result)
    data = request.data
    if not isinstance(data, dict):
        raise ValidationError({"detail": "Provide a valid scenario request."})
    op = data.get("operation")
    if op == "load":
        suite = get_object_or_404(ws.suites, pk=suite_id(data))
        return Response({**describe(suite), "pack": suite.pack})
    if op == "save-suite":
        if role not in ("demo", "operator", "reviewer", "manager"):
            raise PermissionDenied()
        return Response(store_suite(ws, actor, data))
    if op == "capture-fielddesk":
        from apps.projects.access import owner
        from apps.projects.replay import snapshot

        private, _ = owner(request)
        pack = snapshot(private)
        return Response({**run(pack), "pack": pack})
    if op == "run":
        pack = validate(Pack(data=data.get("pack")))
        return Response({**run(pack), "pack": pack})
    if op == "preview":
        return Response(preview(validate(Case(data=data.get("case")))))
    if op == "save-case":
        if role in ("viewer", "snapshot") or not ws.synthetic:
            raise PermissionDenied()
        case = validate(Case(data=data.get("case")))
        return Response(create_case(ws, actor, case, data.get("token")))
    raise ValidationError({"detail": "Choose an available studio operation."})
