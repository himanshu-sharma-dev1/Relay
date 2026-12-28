"""V1 trusted Python reader protocol. No uploaded or user-selected code."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime

import httpx


@dataclass(frozen=True, slots=True)
class ReadRequest:
    source: str
    key: str
    client: httpx.Client


@dataclass(frozen=True, slots=True)
class ReadResult:
    jobs: list[dict]
    as_of: datetime
    complete: bool


@dataclass(frozen=True, slots=True)
class Connector:
    name: str
    read: Callable[[ReadRequest], ReadResult]
    version: int = 1


class MissingCredential(Exception):
    """The operator must provision a read-only credential."""


class Unavailable(Exception):
    """The destination could not complete an authoritative lookup."""
