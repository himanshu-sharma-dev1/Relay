"""Hosted Gemini profiles. Prices are standard text USD per million tokens."""

from django.conf import settings

from .sources import check

RATES = {
    "gemini-3.5-flash-lite": (0.30, 2.50),
    "gemini-3.1-flash-lite": (0.25, 1.50),
    "gemini-2.5-flash-lite": (0.10, 0.40),
}


def models():
    return list(
        dict.fromkeys(
            [settings.RELAY_GEMINI_MODEL, "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]
        )
    )


def profile(data):
    model = data.get("model") or settings.RELAY_GEMINI_MODEL
    judge_model = data.get("judge_model") or model
    check(
        all(isinstance(m, str) and m in models() for m in [model, judge_model]),
        "Choose an available Gemini profile.",
    )
    rubric = data.get("rubric", "")
    check(
        isinstance(rubric, str) and len(rubric) <= 500, "Use a judging rubric up to 500 characters."
    )
    return {"model": model, "judge_model": judge_model, "rubric": rubric.strip()}
