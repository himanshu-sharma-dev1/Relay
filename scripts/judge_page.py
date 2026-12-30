"""Rebuild the inline data in the offline judge experiment from the public recordings."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))

PAGE = ROOT / "examples" / "Relay-Score-Replay.html"
START = '<script type="application/json" id="captures">'
END = "</script>"
LABELS = {"invoice": "Invoice", "devops": "DevOps", "support": "Support", "connect": "Parcel"}


def replay_rows():
    from apps.projects.demo_evidence import LESSONS, evaluate, recordings

    for lesson in LESSONS:
        for name, record in recordings(lesson):
            result = evaluate(name, record)
            if not result["matches_recording"] or result["model"] != "gemini-3.5-flash-lite":
                raise ValueError(f"Review the changed recording for {lesson} / {name}.")
            row = {
                "name": LABELS[lesson],
                "run": name,
                "lesson": lesson,
                "score": result["judge"]["score"] if result["judge"] else None,
                "source": result["source"],
                "out": result["output"],
                "checks": result["checks"],
            }
            if lesson == "support":
                wrong = {**record["output"], "category": "general"}
                control = evaluate(name, {**record, "output": wrong})
                row["wrong"] = {"out": control["output"], "checks": control["checks"]}
            yield row


def render(template):
    if template.count(START) != 1:
        raise ValueError("Expected one capture block.")
    before, body = template.split(START)
    if END not in body:
        raise ValueError("The capture block is missing its closing tag.")
    _, after = body.split(END, 1)
    data = json.dumps(list(replay_rows()), ensure_ascii=True, indent=2).replace("<", r"\u003c")
    return f"{before}{START}\n{data}\n{END}{after}"


if __name__ == "__main__":
    PAGE.write_text(render(PAGE.read_text(encoding="utf-8")), encoding="utf-8")
    print(f"Refreshed the inline captures in {PAGE.name}.")
