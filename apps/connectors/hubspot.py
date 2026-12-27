"""Search deals by an independent source ID. Never mutate a HubSpot account."""

from django.conf import settings

SEARCH = "https://api.hubapi.com/crm/v3/objects/deals/search"
FIELDS = ["relay_enquiry_id", "relay_branch", "hubspot_owner_id"]


def deals(client, key):
    if not settings.RELAY_HUBSPOT_TOKEN:
        raise ValueError("Missing HubSpot token")
    query = {
        "filterGroups": [
            {"filters": [{"propertyName": FIELDS[0], "operator": "EQ", "value": key}]}
        ],
        "properties": FIELDS,
        "limit": 100,
    }
    jobs = {}
    total = None
    for _ in range(10):
        response = client.post(
            SEARCH,
            headers={"Authorization": "Bearer " + settings.RELAY_HUBSPOT_TOKEN},
            json=dict(query),
        )
        response.raise_for_status()
        page = response.json()
        if not isinstance(page, dict) or not isinstance(page["results"], list):
            raise ValueError("Invalid deal search")
        if total is None:
            total = page["total"]
        if type(page["total"]) is not int or page["total"] != total:
            raise ValueError("Search changed during pagination")
        for deal in page["results"]:
            if not isinstance(deal, dict) or not isinstance(deal["properties"], dict):
                raise ValueError("Invalid deal")
            props = deal["properties"]
            if props[FIELDS[0]] != key or deal["id"] in jobs:
                raise ValueError("Ambiguous deal search")
            jobs[deal["id"]] = {
                "job_id": deal["id"],
                "branch": props[FIELDS[1]],
                "owner": props[FIELDS[2]],
                "enquiry_id": key,
            }
        if not page.get("paging"):
            if len(jobs) != total:
                raise ValueError("Truncated deal search")
            return list(jobs.values())
        query["after"] = int(page["paging"]["next"]["after"])
    raise ValueError("Too many pages")
