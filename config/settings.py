import json
import os
import secrets
import sys
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent
DEMO = os.getenv("RELAY_DEMO", "1") == "1"
DEBUG = False
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if not DEMO:
        raise ImproperlyConfigured("Set DJANGO_SECRET_KEY outside demo mode")
    path = BASE_DIR / ".local-key"
    try:
        with path.open("x") as f:
            path.chmod(0o600)
            f.write(secrets.token_urlsafe(48))
    except FileExistsError:
        pass
    SECRET_KEY = path.read_text()
ALLOWED_HOSTS = os.getenv("RELAY_HOSTS", "localhost,127.0.0.1,[::1]").split(",")
INSTALLED_APPS = [
    "django.contrib." + x
    for x in ("admin", "auth", "contenttypes", "sessions", "messages", "staticfiles")
] + ["rest_framework", "apps.workspaces", "apps.ingestion"]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "config.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "frontend/dist"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]
WSGI_APPLICATION = "config.wsgi.application"
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "relay.sqlite3",
        "OPTIONS": {"timeout": 20, "transaction_mode": "IMMEDIATE"},
    }
}
# LiveServerTestCase shares one in-memory connection across request threads.
# Disable the sqlite statement cache only for that test process.
if "test" in sys.argv:
    DATABASES["default"]["OPTIONS"]["cached_statements"] = 0
if os.getenv("PGHOST"):
    DATABASES["default"] = {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.getenv("PGDATABASE", "relay"),
        "USER": os.getenv("PGUSER", "relay"),
        "PASSWORD": os.getenv("PGPASSWORD", ""),
        "HOST": os.environ["PGHOST"],
        "PORT": os.getenv("PGPORT", "5432"),
    }
TIME_ZONE = "UTC"
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = [BASE_DIR / "frontend/dist"] if (BASE_DIR / "frontend/dist").exists() else []
REST_FRAMEWORK = {
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
}
DATA_UPLOAD_MAX_MEMORY_SIZE = 131072
RELAY_SOURCE_KEYS = json.loads(os.getenv("RELAY_SOURCE_KEYS") or "{}")
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = os.getenv("RELAY_HTTPS") == "1"
SECURE_CONTENT_TYPE_NOSNIFF = True
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation." + v}
    for v in [
        "UserAttributeSimilarityValidator",
        "MinimumLengthValidator",
        "CommonPasswordValidator",
        "NumericPasswordValidator",
    ]
]
INSTALLED_APPS += ["apps.verification", "apps.incidents"]
INSTALLED_APPS += ["apps.connectors"]
RELAY_CRM_URLS = json.loads(os.getenv("RELAY_CRM_URLS") or "{}")
CELERY_BROKER_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
CELERY_BEAT_SCHEDULE = {"scan-due": {"task": "apps.connectors.tasks.scan", "schedule": 15.0}}
CELERY_TASK_IGNORE_RESULT = True
INSTALLED_APPS += ["apps.recovery", "apps.investigations", "apps.console"]
LOGIN_REDIRECT_URL = "/"
LOGOUT_REDIRECT_URL = "/"

RELAY_HUBSPOT_SOURCE = os.getenv("RELAY_HUBSPOT_SOURCE", "")
RELAY_HUBSPOT_TOKEN = os.getenv("RELAY_HUBSPOT_TOKEN", "")
RELAY_LOCAL_IMPORT = os.getenv("RELAY_LOCAL_IMPORT") == "1"
RELAY_N8N_LAB = os.getenv("RELAY_N8N_LAB") == "1"

RELAY_EXAMPLES = os.getenv("RELAY_EXAMPLES") == "1"
RELAY_EXAMPLE_PORT = 1655
RELAY_EXAMPLE_HOME = BASE_DIR / ".relay-examples"
RELAY_RETURN_READERS = {
    n: os.getenv("RELAY_" + n.upper() + "_READER", "") for n in ("support", "invoice", "devops")
}

# An explicit project credential takes priority over unrelated shell defaults.
gemini_file = BASE_DIR / ".env.gemini"
RELAY_GEMINI_KEY = os.getenv("RELAY_GEMINI_KEY", "")
if not RELAY_EXAMPLES and not RELAY_GEMINI_KEY and gemini_file.is_file():
    RELAY_GEMINI_KEY = next(
        (
            line.partition("=")[2].strip()
            for line in gemini_file.read_text().splitlines()
            if line.startswith("GEMINI_API_KEY=")
        ),
        "",
    )
RELAY_AI_PROVIDER = os.getenv("RELAY_AI_PROVIDER") or ("gemini" if RELAY_GEMINI_KEY else "off")
if RELAY_AI_PROVIDER == "gemini" and not RELAY_GEMINI_KEY:
    RELAY_GEMINI_KEY = os.getenv("GEMINI_API_KEY", "")
RELAY_GEMINI_MODEL = os.getenv("RELAY_GEMINI_MODEL", "gemini-3.5-flash-lite")
RELAY_AI_DAILY_LIMIT = int(os.getenv("RELAY_AI_DAILY_LIMIT", "40"))
RELAY_AI_REDACTED = os.getenv("RELAY_AI_REDACTED") == "1"

RELAY_SHEETS_SOURCE = os.getenv("RELAY_SHEETS_SOURCE", "")
RELAY_SHEETS_ID = os.getenv("RELAY_SHEETS_ID", "")
RELAY_SHEETS_CREDENTIALS_FILE = os.getenv("RELAY_SHEETS_CREDENTIALS_FILE", "")
RELAY_AIRTABLE_SOURCE = os.getenv("RELAY_AIRTABLE_SOURCE", "")
RELAY_AIRTABLE_BASE = os.getenv("RELAY_AIRTABLE_BASE", "")
RELAY_AIRTABLE_TABLE = os.getenv("RELAY_AIRTABLE_TABLE", "")
RELAY_AIRTABLE_TOKEN = os.getenv("RELAY_AIRTABLE_TOKEN", "")
RELAY_GITHUB_SOURCE = os.getenv("RELAY_GITHUB_SOURCE", "")
RELAY_GITHUB_REPOSITORY = os.getenv("RELAY_GITHUB_REPOSITORY", "")
RELAY_GITHUB_TOKEN = os.getenv("RELAY_GITHUB_TOKEN", "")
RELAY_POSTGRES_SOURCE = os.getenv("RELAY_POSTGRES_SOURCE", "")
RELAY_POSTGRES_DSN = os.getenv("RELAY_POSTGRES_DSN", "")
RELAY_CONNECTOR_PLUGINS = json.loads(os.getenv("RELAY_CONNECTOR_PLUGINS") or "{}")


def check_reader_settings():
    if any(
        not isinstance(d, dict)
        for d in [RELAY_CONNECTOR_PLUGINS, RELAY_CRM_URLS, RELAY_SOURCE_KEYS]
    ):
        raise ImproperlyConfigured("Connector mappings must be JSON objects.")
    sources = [
        s
        for s in [
            RELAY_SHEETS_SOURCE,
            RELAY_HUBSPOT_SOURCE,
            RELAY_AIRTABLE_SOURCE,
            RELAY_GITHUB_SOURCE,
            RELAY_POSTGRES_SOURCE,
            *RELAY_CONNECTOR_PLUGINS,
            *RELAY_CRM_URLS,
        ]
        if s
    ]
    if len(set(sources)) != len(sources):
        raise ImproperlyConfigured("Choose a single destination per Relay source.")


check_reader_settings()

INSTALLED_APPS += [
    "apps.operations",
    "apps.flows",
    "apps.builds",
    "apps.agents",
    "apps.projects",
    "apps.gateway",
    "apps.workflows",
]

# Workflow metadata has a separate, read-only allowlist from GitHub Issues.
RELAY_ACTIONS_SOURCE = os.getenv("RELAY_ACTIONS_SOURCE", "")
RELAY_ACTIONS_REPOSITORIES = [
    s.strip().lower() for s in os.getenv("RELAY_ACTIONS_REPOSITORIES", "").split(",") if s.strip()
]
RELAY_ACTIONS_TOKEN = os.getenv("RELAY_ACTIONS_TOKEN", "")

RELAY_WORKFLOW_LAB = os.getenv("RELAY_WORKFLOW_LAB") == "1"
RELAY_PERSONAL = os.getenv("RELAY_PERSONAL") == "1"
if RELAY_PERSONAL:
    if DEMO or os.getenv("PGHOST") or RELAY_LOCAL_IMPORT:
        raise ImproperlyConfigured("Run the isolated personal profile through scripts/live.py.")
    ALLOWED_HOSTS = ["127.0.0.1", "localhost"]
    DATABASES["default"]["NAME"] = BASE_DIR / ".relay-personal" / "state.sqlite3"
    SESSION_COOKIE_NAME = "relay_operator"
    SESSION_COOKIE_AGE = 43200
    SESSION_COOKIE_SAMESITE = "Strict"

if RELAY_EXAMPLES:
    if not RELAY_PERSONAL:
        raise ImproperlyConfigured("Start the examples with scripts/showcase.py.")
    DATABASES["default"]["NAME"] = BASE_DIR / ".relay-examples" / "state.sqlite3"
    STATIC_ROOT = BASE_DIR / ".relay-examples" / "static"
    SESSION_COOKIE_NAME = "relay_examples"
    # Top-level links from the localhost client apps open the matching review.
    SESSION_COOKIE_SAMESITE = "Lax"
    CSRF_COOKIE_NAME = "relay_example_csrf"
    RELAY_ACTIONS_TOKEN = ""
    RELAY_GEMINI_KEY = ""
    RELAY_AI_DAILY_LIMIT = 10000
