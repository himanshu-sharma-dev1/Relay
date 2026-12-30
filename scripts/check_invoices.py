"""Check extracted invoice data without Django, API keys, or provider calls."""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from apps.projects.invoice_review import aggregate, decision, evaluate, metrics, render


def unique(items):
    data = dict(items)
    if len(data) != len(items):
        raise ValueError("Duplicate JSON keys are ambiguous.")
    return data


def read_json(path):
    if path.stat().st_size > 64000:
        raise ValueError("Use a JSON file under 64 KB.")
    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--html", type=Path, help="Create a portable, offline exercise with public data."
    )
    mode.add_argument(
        "--check",
        nargs=2,
        metavar=("SOURCE.txt", "ANSWER.json"),
        type=Path,
        help="Evaluate local files. Print only checks. Exit 1 means hold.",
    )
    mode.add_argument("--trials", type=Path, nargs="+", help="Summarize completed trial exports.")
    mode.add_argument(
        "--json", action="store_true", help="Print the 20 public rule results as JSON."
    )
    args = parser.parse_args()
    try:
        if args.check:
            source, answer = args.check
            if source.stat().st_size > 24000:
                raise ValueError("Use an invoice of at most 6,000 characters.")
            result = decision(source.read_text(encoding="utf-8-sig"), read_json(answer))
            print(json.dumps(result, indent=2))
            return int(result["decision"] == "hold")
        if args.trials:
            print(json.dumps(aggregate([read_json(p) for p in args.trials]), indent=2))
            return 0
        cases = evaluate()
        stats = metrics(cases)
        if args.html:
            page = render()
            with args.html.open("x", encoding="utf-8") as handle:
                handle.write(page)
            print(f"Wrote {args.html}. Open it in a browser.")
        elif args.json:
            print(json.dumps({"summary": stats, "cases": cases}, indent=2))
        else:
            for row in cases:
                status = "OK" if row["decision"] == row["expect"] else "MISMATCH"
                reason = ", ".join(n for n, ok in row["checks"].items() if not ok)
                print(f"{status:8} {row['id']:12} {row['decision']:6}  {reason}")
            print(
                f"{stats['matched']}/{stats['total']} labels matched. "
                f"{stats['false_review']} wrongly sent to review. "
                f"{stats['false_hold']} wrongly held."
            )
            print("Synthetic cases. Review still requires a person. No model calls or payments.")
        return int(stats["matched"] != stats["total"])
    except (KeyError, TypeError, ValueError, RecursionError, OSError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    sys.exit(main())
