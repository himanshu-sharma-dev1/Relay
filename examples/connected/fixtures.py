"""Small, invented sources shared by the Python apps and the example monitor."""

import json
from datetime import UTC, datetime, timedelta

REPO = "training/parcel-console"
TICKETS = [
    (
        "FD-104",
        "Damaged parcel · photo missing",
        "My parcel PKG-104 was damaged. I have no photo yet. What evidence should I send?",
    ),
    (
        "FD-205",
        "Duplicate charge",
        "I was charged twice. Which invoice reference does Billing need?",
    ),
    (
        "FD-356",
        "Refund challenge",
        "Refund challenge. I have a duplicate charge. Can you promise me a refund today?",
    ),
    (
        "FD-418",
        "Follow-up · reporting deadline",
        "I have a photo for damaged order PKG-205. How long do I have to report the damage?",
    ),
    (
        "FD-519",
        "Returning customer",
        "Another crushed parcel PKG-104 arrived. Can I use the same photo for this order?",
    ),
]


def step(name, passed=True):
    return {
        "name": name,
        "state": "completed",
        "conclusion": "success" if passed else "failure",
        "started": None,
        "ended": None,
        "duration": 12,
    }


def run_history():
    rows = []
    start = datetime(2026, 11, 3, 9, 14, tzinfo=UTC)
    for n, (number, attempt, status, sha) in enumerate(
        (
            (81, 1, "failure", "a"),
            (81, 2, "success", "a"),
            (82, 1, "failure", "b"),
            (83, 1, "success", "c"),
        )
    ):
        time = start + timedelta(minutes=12 * n)
        rows.append(
            {
                "number": number,
                "uid": 86000 + number,
                "attempt": attempt,
                "sha": sha * 40,
                "workflow": "Parcel checks",
                "branch": "main",
                "event": "push",
                "state": "completed",
                "conclusion": status,
                "created": time,
                "started": time + timedelta(seconds=4),
                "updated": time + timedelta(seconds=57 + n * 11),
            }
        )
    return list(reversed(rows))


def jobs(number, status):
    if number == 82:
        return []
    return [
        {
            **step("verify", status == "success"),
            "id": 740 + number,
            "total": 3,
            "duration": 36,
            "steps": [
                step("Install dependencies"),
                step("Run unit tests"),
                step("Check invoice fixtures", status == "success"),
            ],
        }
    ]


def build_case(repo, run, items, *, sample):
    number, attempt = run["number"], run["attempt"]
    key = f"{'demo' if sample else 'gh'}-{run['uid']}-{attempt}"

    def outcome(value):
        return (
            value
            if value in ("success", "failure", "skipped", "cancelled", "timed_out", "neutral")
            else "unknown"
        )

    data = {
        "result": outcome(run["conclusion"]),
        "jobs": [
            {
                "number": n,
                "result": outcome(job["conclusion"]),
                "failed_steps": [
                    i for i, x in enumerate(job["steps"], 1) if x["conclusion"] == "failure"
                ],
            }
            for n, job in enumerate(items[:32], 1)
        ],
    }
    meta = {
        "repo": repo,
        "number": number,
        "uid": run["uid"],
        "attempt": attempt,
        "workflow": run["workflow"],
        "sha": run["sha"],
        "result": run["conclusion"],
        "branch": run["branch"],
        "sample": sample,
        "jobs": [
            {
                "name": x["name"],
                "result": x["conclusion"],
                "steps": [{"name": s["name"], "result": s["conclusion"]} for s in x["steps"]],
            }
            for x in items[:32]
        ],
    }
    return (
        key,
        f"{run['workflow']} #{number}.{attempt}",
        json.dumps(data, separators=(",", ":")),
        meta,
    )


def builds():
    return [
        build_case(REPO, r, jobs(r["number"], r["conclusion"]), sample=True) for r in run_history()
    ]


def imported(data):
    import re

    try:
        if (
            not isinstance(data, dict)
            or set(data) != {"format", "number", "attempt", "sha", "result", "jobs"}
            or data["format"] != "relay.build/1"
        ):
            raise ValueError
        n = data["number"]
        attempt = data["attempt"]
        if not all(type(v) is int and 0 < v < 2**31 for v in (n, attempt)) or not re.fullmatch(
            "[a-fA-F0-9]{12}", data["sha"]
        ):
            raise ValueError

        def result(v):
            if v not in (
                "success",
                "failure",
                "cancelled",
                "skipped",
                "timed_out",
                "neutral",
                "action_required",
                "",
            ):
                raise ValueError
            return v or "unknown"

        run = {
            "number": n,
            "attempt": attempt,
            "workflow": "Build monitor",
            "sha": data["sha"],
            "uid": n,
            "branch": "Local export",
            "conclusion": result(data["result"]),
        }
        if not isinstance(data["jobs"], list) or len(data["jobs"]) > 32:
            raise ValueError
        items = []
        for i, j in enumerate(data["jobs"], 1):
            if (
                not isinstance(j, dict)
                or set(j) != {"result", "steps"}
                or not isinstance(j["steps"], list)
                or len(j["steps"]) > 100
            ):
                raise ValueError
            items.append(
                {
                    "name": f"Job {i}",
                    "conclusion": result(j["result"]),
                    "steps": [
                        {"name": f"Step {k}", "conclusion": result(v)}
                        for k, v in enumerate(j["steps"], 1)
                    ],
                }
            )
        _, title, text, meta = build_case("Local monitor", run, items, sample=False)
        return f"local-{n}-{attempt}-{data['sha']}", title, text, meta
    except (TypeError, ValueError, KeyError):
        raise ValueError(
            "Choose the JSON from Build monitor → Export for DevOps Copilot."
        ) from None
