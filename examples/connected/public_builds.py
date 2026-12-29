"""Optional public GitHub example. Fixed repository and GET metadata only."""

import os
import re

import httpx

from .fixtures import build_case

PUBLIC_REPO = os.environ.get("RELAY_PUBLIC_REPO", "")


def fetch(client, path):
    response = client.get(f"https://api.github.com/repos/{PUBLIC_REPO}/actions/{path}")
    response.raise_for_status()
    if len(response.content) > 5_000_000:
        raise ValueError("Metadata is too large.")
    return response.json()


def safe(value):
    if (
        not isinstance(value, str)
        or not value.isprintable()
        or re.search(r"(token|secret|password|://|@|[\w-]{32,})", value, re.I)
        or value.lower().startswith("run ")
    ):
        return "Unnamed step"
    return value[:96]


def snapshots():
    if not re.fullmatch(r"[A-Za-z0-9-]{1,39}/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}", PUBLIC_REPO):
        raise ValueError("No public repository configured. Import a Build monitor export.")
    try:
        with httpx.Client(
            timeout=9,
            trust_env=False,
            follow_redirects=False,
            headers={"User-Agent": "Relay-read-only-example"},
        ) as client:
            rows = fetch(client, "runs?per_page=40&status=completed")["workflow_runs"]
            choices = []
            for status in ["failure", "success"]:
                entry = next(
                    (
                        x
                        for x in rows
                        if x["conclusion"] == status
                        and x["repository"]["full_name"].casefold() == PUBLIC_REPO.casefold()
                    ),
                    None,
                )
                if entry:
                    choices.append(entry)
            if not choices:
                raise ValueError("No GitHub attempts found.")
            records = []
            for row in choices:
                uid, attempt = int(row["id"]), int(row["run_attempt"])
                run = {
                    "uid": uid,
                    "attempt": attempt,
                    "number": int(row["run_number"]),
                    "workflow": safe(row["name"]),
                    "sha": row["head_sha"][:40],
                    "branch": safe(row["head_branch"]),
                    "conclusion": row["conclusion"],
                }
                response = fetch(client, f"runs/{uid}/attempts/{attempt}/jobs?per_page=32")
                jobs = response["jobs"]
                if (
                    not isinstance(jobs, list)
                    or response["total_count"] != len(jobs)
                    or len(jobs) > 32
                    or any(len(job.get("steps", [])) > 100 for job in jobs)
                ):
                    raise ValueError("Incomplete build response.")
                items = [
                    {
                        "name": safe(j["name"]),
                        "conclusion": j["conclusion"],
                        "steps": [
                            {"name": safe(s["name"]), "conclusion": s["conclusion"]}
                            for s in j.get("steps", [])[:100]
                        ],
                    }
                    for j in jobs
                ]
                records.append(build_case(PUBLIC_REPO, run, items, sample=False))
            return records
    except (ValueError, KeyError, IndexError, AttributeError, TypeError, httpx.HTTPError):
        raise ValueError(
            "No readable public GitHub metadata. Check access and rate limits. Existing attempts remain available."
        ) from None
