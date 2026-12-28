"""Independent offline queue for the Relay integration example. Standard library only."""

import argparse
import json
import os
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / ".relay-personal" / "fielddesk"
SAMPLES = [
    ("support", "I was billed twice for one subscription this morning. Can I get a refund?"),
    ("support", "My parcel has not arrived after nine working days. What should I do?"),
    ("invoice", "Invoice INV-2081\nCurrency USD\nSubtotal 450.00\nTax 36.00\nTotal 486.00"),
    ("invoice", "Invoice INV-2082\nCurrency USD\nSubtotal 215.00\nTax 10.00\nTotal 275.00"),
]


def submit(project, text, key=None):
    key = key or uuid.uuid4().hex[:12]
    path = ROOT / (key + ".json")
    if not text.strip() or len(text) > 6000:
        raise SystemExit("Use 1–6000 characters of plain text.")
    with path.open("x", encoding="utf-8") as handle:
        json.dump({"project": project, "text": text}, handle)
    print(key, project, "queued")


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("op", choices=["seed", "list", "support", "invoice", "read"])
    parser.add_argument("value", nargs="?")
    args = parser.parse_args()
    ROOT.mkdir(parents=True, exist_ok=True, mode=0o700)
    if args.op == "seed":
        for i, (project, text) in enumerate(SAMPLES):
            key = f"sample-{i + 1}"
            if not (ROOT / (key + ".json")).exists():
                submit(project, text, key)
    elif args.op == "list":
        for path in sorted(ROOT.glob("*.json")):
            print(path.stem, "reviewed" if path.with_suffix(".result").exists() else "queued")
    elif args.op == "read":
        item = next((p for p in ROOT.glob("*.result") if p.stem == args.value), None)
        if not item:
            parser.error("No reviewed result with this ID.")
        print(json.dumps(json.loads(item.read_text()), indent=2))
    elif args.value:
        submit(args.op, Path(args.value).read_text(encoding="utf-8"))
    else:
        parser.error("Supply a text file path.")


if __name__ == "__main__":
    main()
