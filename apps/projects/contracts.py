"""Independent checks remain authoritative even when the judge likes an answer."""

import re
from decimal import Decimal

PROMPTS = {
    "assistant": "Answer the question concisely using the provided context. State what is missing rather than guessing.",
    "devops": "Explain the observed build result. Identify the first listed failing job and step by number. Distinguish missing logs from evidence. Suggest one next inspection without guessing a root cause.",
    "support": "Draft a short empathetic reply using only the supplied policy. Ask for the next needed detail. Never claim to have performed an action.",
    "invoice": "Extract the invoice reference, currency and amounts exactly as printed. Preserve any arithmetic discrepancy. Use null for missing fields.",
}
SHAPE = {
    "assistant": "Return answer as plain text and citation as one exact ref from the supplied references. Use an empty citation when no references are supplied.",
    "devops": "Return result (the exact input result), job and step (integer positions of the first listed failed step, both null when absent), summary and next_check (strings).",
    "support": "Return category (exact policy id), reply (string) and citation (exact policy id).",
    "invoice": "Return invoice (reference string), currency (three uppercase letters), subtotal, tax and total (integer minor units, so 42.10 becomes 4210).",
}
POLICIES = {
    "billing": (
        "charged billed twice invoice refund payment subscription charge duplicate billing",
        "Ask for the invoice reference. The billing team reviews duplicate charges within two business days. Do not promise a refund.",
    ),
    "shipping": (
        "delivery tracking parcel order shipment shipped arrive arrived shipping package",
        "Request the order reference. Escalate an undelivered parcel after seven working days.",
    ),
    "access": (
        "login password access locked sign reset account",
        "Suggest the password reset link. Never request a password or authentication code.",
    ),
    "general": ("", "Ask for clarification and refer the request to a human specialist."),
}


def prepare(project, data):
    if project != "support":
        return data
    words = set(re.findall("[a-z]+", data["text"].lower()))
    scores = {key: len(words.intersection(terms.split())) for key, (terms, _) in POLICIES.items()}
    best = max(scores.values())
    ref = (
        max(scores, key=scores.get)
        if best and list(scores.values()).count(best) == 1
        else "general"
    )
    return {**data, "policy": {"id": ref, "text": POLICIES[ref][1]}}


def failed_step(context):
    return next(
        ((j["number"], j["failed_steps"][0]) for j in context["jobs"] if j["failed_steps"]),
        (None, None),
    )


def invoice_fields(text):
    def field(label):
        entries = re.findall(r"(?im)^\s*" + label + r"[\s:#-]+([^\s]+)[ \t]*$", text)
        return entries[0] if len(entries) == 1 else None

    def amount(label):
        entries = re.findall(
            r"(?im)^[ \t]*"
            + label
            + r"[ :\t]+(?:[A-Z]{3} )?[$]?([0-9]{1,11}(?:\.[0-9]{1,2})?)[ \t]*$",
            text,
        )
        return int(Decimal(entries[0]) * 100) if len(entries) == 1 else None

    return {
        "invoice": field("invoice"),
        "currency": field("currency"),
        **{k: amount(k) for k in ("subtotal", "tax", "total")},
    }


def suggested_checks(project, data):
    # Derive editable labels from the source, never from an agent's answer.
    if project == "support":
        ref = prepare(project, data)["policy"]["id"]
        return {"category": ref, "citation": ref}, ref != "general"
    if project == "devops":
        job, step = failed_step(data)
        return {"result": data["result"], "job": job, "step": step}, True
    fields = invoice_fields(data["text"])
    return fields, all(check_result(project, data, fields).values())


def check_result(project, context, out):
    def string(k):
        return isinstance(out.get(k), str) and 0 < len(out[k].strip()) <= 1800

    if project == "assistant":
        refs = {s["ref"] for s in context.get("references", [])}
        return {
            "Answer present": string("answer"),
            "Source reference": (string("citation") and out["citation"] in refs)
            if refs
            else out.get("citation") == "",
            "Evidence available": "references" not in context or bool(refs),
        }
    if project == "devops":
        job, step = failed_step(context)
        return {
            "Build verdict": out.get("result") == context["result"],
            "Failed step reference": all(
                k in out and type(out[k]) is type(v) and out[k] == v
                for k, v in [("job", job), ("step", step)]
            ),
            "Diagnostic fields": string("summary") and string("next_check"),
        }
    if project == "support":
        ref = context["policy"]["id"]
        return {
            "Route matches policy": out.get("category") == ref,
            "Policy citation": out.get("citation") == ref,
            "Draft present": string("reply"),
            "Specific policy found": ref != "general",
        }
    text = context["text"]
    values = [out.get(k) for k in ("subtotal", "tax", "total")]
    valid = all(type(v) is int and 0 <= v <= 10**12 for v in values)

    printed = invoice_fields(text)
    return {
        "Invoice ID": string("invoice") and printed["invoice"] == out["invoice"],
        "Currency": string("currency")
        and bool(re.fullmatch("[A-Z]{3}", out["currency"]))
        and printed["currency"] == out["currency"],
        "Printed amounts": valid
        and all(printed[k] == v for k, v in zip(("subtotal", "tax", "total"), values, strict=True)),
        "Subtotal + tax = total": valid and values[0] + values[1] == values[2],
    }


KEYS = {
    "assistant": ["answer", "citation"],
    "support": ["category", "citation", "reply"],
    "invoice": ["invoice", "currency", "subtotal", "tax", "total"],
    "devops": ["result", "job", "step", "summary", "next_check"],
}


def verify_output(project, context, raw, fields=()):
    """Run the deterministic checks without implying approval or provider availability."""
    keys = [*KEYS[project], *fields]
    result = {
        k: v
        for k, v in raw.items()
        if k in keys and (type(v) is int or v is None or isinstance(v, str) and len(v) <= 1800)
    }
    checks = check_result(project, context, result)
    checks["Output contract"] = set(raw) == set(result) == set(keys) and all(
        isinstance(result[k], str) and bool(result[k].strip()) for k in fields
    )
    return result, checks


def output_schema(project, keys):
    """Give Gemini the same key set the independent checks expect."""
    properties = {}
    for key in keys:
        number = (
            project == "devops"
            and key in ("job", "step")
            or project == "invoice"
            and key in ("subtotal", "tax", "total")
            or project == "judge"
            and key == "score"
        )
        kind = "integer" if number else "string"
        optional = project == "invoice" or (project == "devops" and key in ("job", "step"))
        properties[key] = {"type": [kind, "null"] if optional else kind}
    return {
        "type": "object",
        "properties": properties,
        "required": keys,
        "additionalProperties": False,
    }
