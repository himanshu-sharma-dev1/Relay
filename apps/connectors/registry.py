"""Operator-defined, per-source bindings. A source has exactly one live reader."""

from collections.abc import Callable
from dataclasses import dataclass

from django.conf import settings
from django.utils.module_loading import import_string

from .airtable import records
from .github import issues
from .hubspot import deals
from .postgres import jobs
from .sdk import Connector
from .sheets import read_sheet


@dataclass(frozen=True)
class Binding:
    key: str
    name: str
    reader: Callable | None = None
    plugin: Connector | None = None


READERS = (
    Binding("hubspot", "HubSpot", deals),
    Binding("sheets", "Google Sheets", read_sheet),
    Binding("airtable", "Airtable", records),
    Binding("github", "GitHub Issues", issues),
    Binding("postgres", "PostgreSQL", jobs),
)
HTTP = Binding("http", "HTTP CRM")
NONE = Binding("none", "No CRM configured")
ERROR = Binding("error", "Check connector settings")


def binding(source):
    if not source:
        return NONE
    choices = [
        r for r in READERS if source == getattr(settings, "RELAY_" + r.key.upper() + "_SOURCE")
    ]
    if settings.RELAY_CRM_URLS.get(source):
        choices.append(HTTP)
    if source in settings.RELAY_CONNECTOR_PLUGINS:
        if choices:
            return ERROR
        try:
            ext = import_string(settings.RELAY_CONNECTOR_PLUGINS[source])
        except Exception:
            # A third-party import error can contain credentials or file paths.
            return ERROR
        if not (
            isinstance(ext, Connector)
            and type(ext.version) is int
            and ext.version == 1
            and callable(ext.read)
            and isinstance(ext.name, str)
            and 1 <= len(ext.name.strip()) <= 40
            and ext.name.isprintable()
        ):
            return ERROR
        return Binding("plugin", ext.name.strip(), plugin=ext)
    # A configured remote reader or signed source always takes precedence.
    if (
        settings.RELAY_PERSONAL
        and not settings.DEMO
        and source == settings.RELAY_ACTIONS_SOURCE
        and not choices
        and not settings.RELAY_SOURCE_KEYS.get(source)
    ):
        return Binding("fielddesk", "Fielddesk")
    return choices[0] if len(choices) == 1 else ERROR if choices else NONE


def adapter_name(source):
    return binding(source).name
