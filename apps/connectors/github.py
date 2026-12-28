"""Translate GitHub issues with exact relay and branch labels to dispatch records."""

import re

from django.conf import settings

from .sdk import MissingCredential


def issues(client, key):
    repo = settings.RELAY_GITHUB_REPOSITORY
    if not settings.RELAY_GITHUB_TOKEN:
        raise MissingCredential
    if not re.fullmatch(r"[A-Za-z0-9_-]+/[A-Za-z0-9_][A-Za-z0-9._-]*", repo) or not re.fullmatch(
        r"[\w.:-]{1,44}", key
    ):
        raise ValueError
    headers = {
        "Authorization": "Bearer " + settings.RELAY_GITHUB_TOKEN,
        "Accept": "application/vnd.github+json",
    }
    url = f"https://api.github.com/repos/{repo}/issues"
    marker = "relay:" + key
    jobs = {}
    for page in range(1, 11):
        response = client.get(
            url,
            headers=headers,
            params={
                "state": "all",
                "labels": marker,
                "per_page": 100,
                "sort": "created",
                "direction": "asc",
                "page": page,
            },
        )
        response.raise_for_status()
        values = response.json()
        if not isinstance(values, list) or len(values) > 100:
            raise ValueError
        for row in values:
            if not isinstance(row, dict):
                raise ValueError
            if "pull_request" in row:
                continue
            labels = [v["name"] for v in row["labels"]]
            branches = [label.partition(":")[2] for label in labels if label.startswith("branch:")]
            markers = [label for label in labels if label.startswith("relay:")]
            number = row["number"]
            if (
                markers != [marker]
                or len(branches) != 1
                or type(number) is not int
                or number < 1
                or number in jobs
            ):
                raise ValueError
            assignee = row["assignee"]
            jobs[number] = {
                "job_id": str(number),
                "enquiry_id": key,
                "branch": branches[0],
                "owner": assignee["login"] if assignee is not None else None,
            }
        # Never forward the token to a URL supplied by the response.
        if "next" not in response.links:
            if 'rel="next"' in response.headers.get("Link", ""):
                raise ValueError
            return list(jobs.values())
    raise ValueError
