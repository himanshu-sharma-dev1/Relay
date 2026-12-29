"""Allowlisted request instrumentation. Configure route prefixes on the application server."""

from .client import Client


def included(path, prefixes):
    parts = path.lower().split("/")
    return any(
        path == p or path.startswith(p.rstrip("/") + "/") for p in prefixes if p
    ) and not any(
        word in parts
        for word in (
            "health",
            "healthz",
            "auth",
            "login",
            "logout",
            "token",
            "tokens",
            "credentials",
            "password",
            "oauth",
            "admin",
            "sdk",
        )
    )


class RelayASGI:
    """FastAPI and other ASGI services. Names are fixed, paths and headers never leave the app."""

    def __init__(self, app, *, client, prefixes):
        self.app = app
        self.client = client
        self.prefixes = prefixes

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not included(scope["path"], self.prefixes):
            return await self.app(scope, receive, send)
        async with self.client.trace("ASGI request") as trace:
            with trace.span("Handle request", "http") as span:

                async def status(event):
                    if event["type"] == "http.response.start":
                        span["status"] = event["status"]
                    await send(event)

                return await self.app(scope, receive, status)


class RelayMiddleware:
    """Django middleware is inactive until both an allowlist and trace key are set."""

    def __init__(self, get_response):
        from django.conf import settings

        self.get_response = get_response
        self.prefixes = getattr(settings, "RELAY_TRACE_PREFIXES", ())
        key = getattr(settings, "RELAY_TRACE_KEY", None)
        self.client = Client(key) if key and self.prefixes else None

    def __call__(self, request):
        if not self.client or not included(request.path, self.prefixes):
            return self.get_response(request)
        with self.client.trace("Django request") as trace:
            with trace.span("Handle request", "http") as span:
                response = self.get_response(request)
                span["status"] = response.status_code
                return response
