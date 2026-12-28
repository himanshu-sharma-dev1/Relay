"""Paginate a dedicated base, matching only the independent enquiry ID."""

import re

from django.conf import settings

from .sdk import MissingCredential


def records(client, key):
    base, table = settings.RELAY_AIRTABLE_BASE, settings.RELAY_AIRTABLE_TABLE
    if not settings.RELAY_AIRTABLE_TOKEN:
        raise MissingCredential()
    if not (
        re.fullmatch(r"app[A-Za-z0-9]+", base)
        and re.fullmatch(r"tbl[A-Za-z0-9]+", table)
        and re.fullmatch(r"[\w.:-]{1,80}", key)
    ):
        raise ValueError
    url = f"https://api.airtable.com/v0/{base}/{table}"
    params = {
        "filterByFormula": f'{{enquiry_id}}="{key}"',
        "pageSize": 100,
        "fields[]": ["enquiry_id", "owner", "branch"],
    }
    jobs = {}
    seen = set()
    for _ in range(10):
        response = client.get(
            url,
            headers={"Authorization": f"Bearer {settings.RELAY_AIRTABLE_TOKEN}"},
            params=dict(params),
        )
        response.raise_for_status()
        page = response.json()
        if not isinstance(page["records"], list) or len(page["records"]) > 100:
            raise ValueError
        for record in page["records"]:
            identity = record["id"]
            fields = record["fields"]
            if (
                not isinstance(identity, str)
                or not isinstance(fields, dict)
                or identity in jobs
                or fields["enquiry_id"] != key
            ):
                raise ValueError
            jobs[identity] = {
                "job_id": identity,
                "enquiry_id": key,
                "branch": fields["branch"],
                "owner": fields.get("owner"),
            }
        if "offset" not in page:
            return list(jobs.values())
        offset = page["offset"]
        if not isinstance(offset, str) or not 1 <= len(offset) <= 512 or offset in seen:
            raise ValueError
        params["offset"] = offset
        seen.add(offset)
    raise ValueError
