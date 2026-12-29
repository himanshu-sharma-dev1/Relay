"""Validate the planning documents and fixture format without network access."""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = [ROOT / "README.md", ROOT / "CONTRIBUTING.md", *sorted((ROOT / "docs").rglob("*.md"))]
STATUSES = {"verified", "pending", "unknown", "missing", "mismatch", "duplicate"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def check_document(path):
    body = path.read_text(encoding="utf-8")
    require(body.startswith("# "), f"Missing title in {path.name}")
    require(body.count("```") % 2 == 0, f"Unclosed code block in {path.name}")
    for link in re.findall(r"\]\(([^)]+)\)", body):
        if link.startswith(("https://", "http://127.0.0.1:", "http://localhost:", "#")):
            continue
        target = (path.parent / link.split("#")[0]).resolve()
        require(target.is_relative_to(ROOT) and target.is_file(), f"{path.name}: {link}")


def check_cases():
    data = json.loads((ROOT / "examples/lead_cases.json").read_text(encoding="utf-8"))
    require(data["schema_version"] == 1 and data["deadline_seconds"] == 300, "Fixture version")
    seen = set()
    labels = set()
    for case in data["cases"]:
        name = case["case_id"]
        require(isinstance(name, str) and name and name not in seen, f"Invalid ID: {name}")
        seen.add(name)
        require(case["expected"] in STATUSES, name)
        labels.add(case["expected"])
        require(type(case["age_seconds"]) is int and case["age_seconds"] >= 0, name)
        require(all(type(case[key]) is bool for key in ("complete", "fresh")), name)
        require(case["attempt"] in {"success", "timeout", "no_trigger"}, name)
        require(case["branch"] and "enquiry_id" in case and isinstance(case["jobs"], list), name)
        for job in case["jobs"]:
            require(set(job) == {"job_id", "enquiry_id", "branch", "owner"}, name)
    require(labels == STATUSES, "Missing outcome fixture")
    return len(seen)


if __name__ == "__main__":
    for document in DOCS:
        check_document(document)
    print(f"Checked {len(DOCS)} Markdown files and {check_cases()} synthetic cases.")
