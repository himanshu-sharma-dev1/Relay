"""Count each original model stage once. Missing rates and partial counts stay unknown."""


def calls(report):
    return [s for s in report.get("trace", ()) if s.get("label") in ("Generate", "Judge")]


def price(report):
    stages = calls(report)
    if stages and all(s.get("usd") is not None for s in stages):
        return sum(s["usd"] for s in stages)
    return None


def usage(report):
    stages = calls(report)
    cost = price(report)
    tokens = [
        s["input"] + s["output"]
        for s in stages
        if s.get("input") is not None and s.get("output") is not None
    ]
    return {
        "calls": len(stages),
        "priced": sum(s.get("usd") is not None for s in stages),
        "usd": round(cost, 9) if cost is not None else None,
        "tokens": sum(tokens) if stages and len(tokens) == len(stages) else None,
    }
