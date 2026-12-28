"""Shared release criteria for the browser and the offline report check."""

from math import ceil, isfinite


def grade(report, min_match=1.0, max_p95=None, max_usd=None):
    columns = len(report["versions"])
    rows = len(report["cases"])
    cells = report["cells"]
    if not report["complete"] or columns not in (1, 2) or not rows or len(cells) != columns * rows:
        raise ValueError("Complete the experiment before evaluating a release.")
    if any(
        type(v) not in (float, int) or not 0 <= v <= 1e12 or not isfinite(v)
        for v in (min_match, max_p95, max_usd)
        if v is not None
    ):
        raise ValueError("Use nonnegative numeric limits.")
    if min_match is None or not 0 <= min_match <= 1:
        raise ValueError("Set --min-match between 0 and 1.")
    if any(not c["run"] or not c["tests"] for c in cells):
        raise ValueError("Run evidence is missing.")
    verdicts = [all(v is True for v in c["tests"].values()) for c in cells]
    target = verdicts[columns - 1 :: columns]
    runs = [c["run"] for c in cells[columns - 1 :: columns]]
    regressions = [
        n
        for n, passed in enumerate(target, 1)
        if columns == 2 and not passed and verdicts[(n - 1) * 2]
    ]
    p95 = sorted(r["ms"] for r in runs)[ceil(rows * 0.95) - 1]
    stages = [s for r in runs for s in r["trace"] if s["label"] in ("Generate", "Judge")]
    cost = (
        round(sum(s["usd"] for s in stages), 9)
        if all(any(s.get("label") == "Generate" for s in r["trace"]) for r in runs)
        and all(s.get("usd") is not None for s in stages)
        else None
    )
    reasons = []
    if regressions:
        reasons.append("regression")
    if sum(target) / rows < min_match:
        reasons.append("match_rate")
    if max_p95 is not None and p95 > max_p95:
        reasons.append("latency")
    if max_usd is not None and (cost is None or cost > max_usd):
        reasons.append("cost_unknown" if cost is None else "cost")
    if any(s.get("error") for s in stages):
        reasons.append("model_error")
    return {
        "passed": not reasons,
        "cases": rows,
        "matches": sum(target),
        "regression_rows": regressions,
        "p95_ms": p95,
        "estimate_usd": cost,
        "reasons": reasons,
    }
