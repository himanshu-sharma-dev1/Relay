"""Parse the small line-oriented invoice format shared by the two demo clients."""

import re
from decimal import Decimal

LABEL = re.compile(r"(invoice|currency|subtotal|tax|total)\b(.*)", re.I | re.ASCII)
AMOUNT = re.compile(r"[ \t:]+(?:([A-Z]{3})[ \t]+)?\$?([0-9]{1,11}(?:\.[0-9]{1,2})?)[ \t]*")
REFERENCE = re.compile(r"[ \t:#-]+([^\s:#][^\s]*)[ \t]*")
AMOUNTS = ("subtotal", "tax", "total")


def read_fields(text):
    """Count recognized lines before parsing, including malformed duplicates."""
    lines = {}
    for line in text.splitlines():
        match = LABEL.fullmatch(line.lstrip())
        if match:
            lines.setdefault(match[1].lower(), []).append(match[2])
    checks = {}

    def single(key):
        entries = lines.get(key, [])
        if len(entries) > 1:
            checks[f"One {key} value"] = False
        return entries[0] if len(entries) == 1 else ""

    def field(key):
        match = REFERENCE.fullmatch(single(key))
        return match[1] if match else None

    fields = {"invoice": field("invoice"), "currency": field("currency")}
    for key in AMOUNTS:
        amount = AMOUNT.fullmatch(single(key))
        fields[key] = int(Decimal(amount[2]) * 100) if amount else None
        if amount and amount[1]:
            checks[f"{key.capitalize()} currency matches header"] = amount[1] == fields["currency"]
    return fields, checks


def invoice_fields(text):
    """Extract the values literally. A copied value may still fail a document check."""
    return read_fields(text)[0]


def verify_invoice(text, out):
    printed, labels = read_fields(text)
    values = [out.get(k) for k in AMOUNTS]
    valid = all(type(v) is int and 0 <= v <= 10**12 for v in values)
    ref, currency = out.get("invoice"), out.get("currency")
    return {
        "Invoice ID": isinstance(ref, str) and 0 < len(ref) <= 1800 and printed["invoice"] == ref,
        "Currency": isinstance(currency, str)
        and bool(re.fullmatch("[A-Z]{3}", currency))
        and printed["currency"] == currency,
        **labels,
        "Printed amounts": valid
        and all(printed[k] == v for k, v in zip(AMOUNTS, values, strict=True)),
        "Subtotal + tax = total": valid and values[0] + values[1] == values[2],
    }
