"""GitHub Actions metadata only. No arbitrary hosts, logs, artifacts or mutations."""

import json
import re

import httpx
from django.utils import timezone
from django.utils.dateparse import parse_datetime

REPO = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]{1,100}")
MASK = re.compile(
    r"(?i)(?:https?://\S+|\S+@\S+|(?:token|password|secret|api_key)\s*[:=]\s*\S+|[\w-]{32,})"
)


class Failed(Exception):
    """Messages contain no credentials or remote response text."""


def valid(repo):
    return isinstance(repo, str) and REPO.fullmatch(repo) and repo.split("/")[1] not in {".", ".."}


def request(repo, path, key):
    if not valid(repo):
        raise Failed("Invalid GitHub repository.")
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "Relay-build-monitor"}
    if key:
        headers["Authorization"] = "Bearer " + key
    try:
        with httpx.Client(
            timeout=httpx.Timeout(12, connect=4), trust_env=False, follow_redirects=False
        ) as client:
            with client.stream(
                "GET",
                f"https://api.github.com/repos/{repo}/actions/{path}",
                params={"per_page": 50},
                headers=headers,
            ) as response:
                if response.status_code != 200:
                    raise Failed(
                        {
                            401: "GitHub rejected the configured credential.",
                            403: "GitHub denied Actions access or limited the request rate.",
                            404: "No readable workflow runs. Check the repository and Actions access.",
                            429: "GitHub limited the request rate. Retry after the reset.",
                        }.get(
                            response.status_code,
                            "GitHub could not return workflow data. Try again later.",
                        )
                    )
                payload = bytearray()
                for chunk in response.iter_bytes():
                    payload.extend(chunk)
                    if len(payload) > 5_000_000:
                        raise Failed("The GitHub response exceeded the metadata limit.")
        return json.loads(payload)
    except (httpx.HTTPError, ValueError, RecursionError):
        raise Failed("GitHub could not be reached or returned invalid metadata.") from None


def number(value, low=1, high=2**31 - 1):
    if type(value) is not int or not low <= value <= high:
        raise ValueError()
    return value


def text(value, limit):
    if not isinstance(value, str):
        raise ValueError()
    return MASK.sub("[redacted]", " ".join(value.split()))[:limit]


def when(v, required=False):
    if v is None and not required:
        return None
    dt = parse_datetime(v)
    if dt is None or timezone.is_naive(dt):
        raise ValueError()
    return dt


def run(row, repo):
    if row["repository"]["full_name"].lower() != repo.lower() or not re.fullmatch(
        r"[a-fA-F0-9]{40,64}", row["head_sha"]
    ):
        raise ValueError()
    return {
        "uid": number(row["id"], high=2**63 - 1),
        "number": number(row["run_number"]),
        "attempt": number(row["run_attempt"]),
        "workflow": text(row.get("name") or "Unnamed workflow", 110),
        "branch": text(row.get("head_branch") or "Detached", 150),
        "sha": row["head_sha"],
        "state": text(row["status"], 40),
        "conclusion": text(row.get("conclusion") or "", 40),
        "event": text(row["event"], 50),
        "created": when(row["created_at"], True),
        "started": when(row.get("run_started_at")),
        "updated": when(row["updated_at"], True),
    }


def times(row, step=False):
    start = when(row.get("started_at"))
    end = when(row.get("completed_at"))
    name = text(row.get("name") or "Unnamed", 100)
    if step and name.lower().startswith("run "):
        # GitHub substitutes the first command when a step has no label.
        # Keep short script paths. Never persist free-form commands.
        script = re.fullmatch(
            r"Run (?:bash|sh|python|python3|node) ([a-zA-Z0-9_./-]{1,64}\.(?:sh|py|js|mjs))", name
        )
        name = "Script · " + script[1] if script else "Shell step"
    return {
        "name": name,
        "state": text(row["status"], 40),
        "conclusion": text(row.get("conclusion") or "", 40),
        "started": start.isoformat() if start else None,
        "ended": end.isoformat() if end else None,
        "duration": max(0, int((end - start).total_seconds())) if start and end else None,
    }


def job(row):
    steps = row.get("steps", [])
    if not isinstance(steps, list):
        raise ValueError()
    return {
        **times(row),
        "id": number(row["id"], high=2**63 - 1),
        "steps": [times(s, True) for s in steps[:100]],
        "total": len(steps),
    }


def read(repo, key, build=None):
    path = "runs" if not build else f"runs/{build.uid}/attempts/{build.attempt}/jobs"
    data = request(repo, path, key)
    try:
        rows = data["jobs" if build else "workflow_runs"]
        if not isinstance(rows, list) or len(rows) > 50:
            raise ValueError()
        return [job(row) if build else run(row, repo) for row in rows], number(
            data["total_count"], low=0
        )
    except (KeyError, TypeError, AttributeError, ValueError, OverflowError):
        raise Failed(
            "GitHub returned an incomplete workflow record. The prior snapshot is intact."
        ) from None
