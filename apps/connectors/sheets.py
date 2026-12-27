"""Read a dedicated Google Sheets Jobs tab using a read-only service identity."""

import re
from functools import lru_cache
from threading import Lock

from django.conf import settings

HEADERS = ["job_id", "enquiry_id", "branch", "owner"]
SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly"
_lock = Lock()


class MissingCredential(Exception):
    pass


@lru_cache(maxsize=1)
def credentials(path):
    from google.oauth2 import service_account

    return service_account.Credentials.from_service_account_file(path, scopes=[SCOPE])


def access_token():
    from google.auth.exceptions import GoogleAuthError
    from google.auth.transport.requests import Request
    from requests import Session
    from requests.exceptions import RequestException

    try:
        with _lock:
            auth = credentials(settings.RELAY_SHEETS_CREDENTIALS_FILE)
            if not auth.valid:
                with Session() as session:
                    session.trust_env = False
                    request = Request(session=session)

                    def refresh(*args, **kwargs):
                        kwargs["timeout"] = 5
                        return request(*args, **kwargs)

                    auth.refresh(refresh)
            return auth.token
    except (OSError, ValueError, TypeError, RequestException, GoogleAuthError):
        raise MissingCredential from None


def read_sheet(client, key):
    book = settings.RELAY_SHEETS_ID
    if (
        not re.fullmatch(r"[a-zA-Z0-9_-]{1,160}", book)
        or not settings.RELAY_SHEETS_CREDENTIALS_FILE
    ):
        raise MissingCredential
    result = client.get(
        f"https://sheets.googleapis.com/v4/spreadsheets/{book}/values/Jobs!A:D",
        params={"majorDimension": "ROWS", "valueRenderOption": "FORMATTED_VALUE"},
        headers={"Authorization": "Bearer " + access_token()},
    )
    result.raise_for_status()
    rows = result.json()["values"]
    if not isinstance(rows, list) or not rows or rows[0] != HEADERS or len(rows) > 5001:
        raise ValueError("Missing header or too many rows")
    matches = []
    ids = set()
    for row in rows[1:]:
        if row == []:
            continue
        if (
            not isinstance(row, list)
            or len(row) not in (3, 4)
            or not all(isinstance(v, str) for v in row)
        ):
            raise ValueError("Invalid sheet entry")
        job_id, enquiry, branch = [v.strip() for v in row[:3]]
        if not job_id or not enquiry or not branch or job_id in ids:
            raise ValueError("Incomplete or ambiguous row")
        ids.add(job_id)
        if enquiry == key:
            matches.append(
                {
                    "job_id": job_id,
                    "enquiry_id": enquiry,
                    "branch": branch,
                    "owner": row[3].strip() if len(row) == 4 else None,
                }
            )
    return matches
