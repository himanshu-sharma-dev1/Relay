"""Query a pre-provisioned, source-scoped view with a read-only transaction."""

import psycopg
from django.conf import settings
from psycopg.rows import dict_row

from .sdk import MissingCredential, Unavailable

SQL = """
SELECT job_id, enquiry_id, branch, owner
FROM public.relay_jobs
WHERE source = %s AND enquiry_id = %s
LIMIT 1001
"""


def jobs(client, key):
    if not settings.RELAY_POSTGRES_DSN:
        raise MissingCredential
    try:
        with psycopg.connect(
            settings.RELAY_POSTGRES_DSN,
            connect_timeout=4,
            row_factory=dict_row,
            options="-c statement_timeout=4000 -c lock_timeout=2000 -c search_path=pg_catalog",
        ) as conn:
            conn.read_only = True
            return conn.execute(SQL, (settings.RELAY_POSTGRES_SOURCE, key)).fetchall()
    except psycopg.Error as exc:
        raise Unavailable from exc
