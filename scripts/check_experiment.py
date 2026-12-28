"""Evaluate an exported Relay report locally. Never initiates provider requests."""

import argparse
import json
import sys
from pathlib import Path

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from apps.projects.quality import grade


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    parser.add_argument("--min-match", type=float, default=1)
    parser.add_argument("--max-p95-ms", type=float)
    parser.add_argument("--max-usd", type=float)
    args = parser.parse_args()
    try:
        verdict = grade(
            json.loads(args.report.read_text()), args.min_match, args.max_p95_ms, args.max_usd
        )
    except (KeyError, ValueError, TypeError, AttributeError, OSError, IndexError):
        print(
            json.dumps({"passed": False, "error": "Invalid, unavailable or incomplete evaluation."})
        )
        return 2
    print(json.dumps(verdict))
    return 0 if verdict["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
