"""Versioned, app-owned SQLite records. The published SDK is the only connection to Relay."""

import json
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path


def mark(item, event):
    item["events"].append({"event": event, "at": datetime.now(UTC).isoformat()})


def create(key, title, text, meta=None):
    item = {
        "id": key,
        "title": title,
        "text": text,
        "version": 1,
        "meta": meta or {},
        "events": [],
        "past": [],
        "result": None,
        "receipt": None,
        "trace": None,
    }
    mark(item, "Source created")
    return item


def source(item):
    return {k: item[k] for k in ("id", "text", "version")}


def request_id(kind, item):
    return f"{kind}-{item['id']}-v{item['version']}"


def change(item, text):
    if not isinstance(text, str) or not 0 < len(text.strip()) <= 6000 or "\x00" in text:
        raise ValueError("Write a request with up to 6,000 characters.")
    if text == item["text"]:
        raise ValueError("Change the request before saving a revision.")
    item["past"].append({k: v for k, v in item.items() if k != "past"})
    item.pop("elapsed", None)
    item.pop("routing", None)
    item.update(
        text=text, events=[], version=item["version"] + 1, result=None, receipt=None, trace=None
    )
    mark(item, "New revision · previous review no longer applies")


def accept(kind, item, result):
    current = item["result"]
    drafted = result.get("receipt")
    if not current or not drafted:
        raise ValueError("Approve a matching draft in Relay before collecting it.")
    if (
        drafted["kind"] != kind
        or drafted["version"] != item["version"]
        or drafted["source_id"] != item["id"]
        or drafted["request_id"] != request_id(kind, item)
        or drafted["run_id"] != current["run_id"]
        or drafted["output"] != current["output"]
        or not drafted["decision"]
        or not current["passed"]
    ):
        raise ValueError("The returned draft does not match this source revision.")
    if item["receipt"] and item["receipt"] != drafted:
        raise ValueError("A different result has already been saved.")
    if not item["receipt"]:
        item["receipt"] = drafted
        mark(item, "Approved draft saved once in the client")


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with self.connect() as db:
            db.execute(
                "create table if not exists items(id text primary key, payload text not null)"
            )

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, timeout=5)
        try:
            with db:
                yield db
        finally:
            db.close()

    def add(self, title, text, meta=None, key=None):
        item = create(key or "FD-" + secrets.token_hex(5), title, text, meta)
        with self.connect() as db:
            saved = db.execute(
                "insert or ignore into items values (?,?)", (item["id"], json.dumps(item))
            )
            if not saved.rowcount:
                existing = json.loads(
                    db.execute("select payload from items where id=?", (item["id"],)).fetchone()[0]
                )
                if meta and (existing["text"] != text or existing["meta"] != meta):
                    raise ValueError(
                        "This attempt already has different evidence. The saved attempt was preserved."
                    )
                return existing
        return item

    def get(self, key):
        with self.connect() as db:
            value = db.execute("select payload from items where id=?", (key,)).fetchone()
        if not value:
            raise ValueError("Select an existing record.")
        return json.loads(value[0])

    def items(self):
        with self.connect() as db:
            return [
                json.loads(x[0])
                for x in db.execute("select payload from items order by rowid desc limit 100")
            ]

    def update(self, prior, item):
        with self.connect() as db:
            saved = db.execute(
                "update items set payload=? where id=? and payload=?",
                (json.dumps(item), item["id"], json.dumps(prior)),
            )
            if not saved.rowcount:
                raise ValueError("The record changed. Refresh before continuing.")
