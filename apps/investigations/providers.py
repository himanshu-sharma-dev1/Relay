"""A bounded, server-only chat interface. No tools or customer text are sent."""

import json
import os
import re
from dataclasses import dataclass, field

import httpx
from django.conf import settings
from django.db.models import F
from django.utils import timezone

from .models import DailyCalls

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
PROMPT = """You assist a dispatcher investigating a service enquiry. Choose the most useful allowed check and ask a short diagnostic question to help a human distinguish possible causes. Base it only on the supplied evidence. No claims, instructions, links, names, contact details, numbers or requests to modify data. Never imply the source of a fault is known. Return a JSON object with exactly three fields. check is one allowed key. citations is a list drawn from source, attempt and crm and must include crm. question is one short English question ending in a question mark."""


@dataclass(frozen=True)
class Provider:
    name: str
    model: str
    url: str
    key: str = field(repr=False)


class Unavailable(Exception):
    """Only public-safe descriptions belong here."""


class KeyRejected(Unavailable):
    """Only explicit key rejections may advance local setup to the next entry."""


def configured():
    if settings.RELAY_EXAMPLES:
        return Provider("Gemini", settings.RELAY_GEMINI_MODEL, "", "examples-only")
    if settings.RELAY_PERSONAL:
        local = settings.BASE_DIR / ".relay-personal" / "gemini.key"
        key = local.read_text().strip() if local.is_file() else settings.RELAY_GEMINI_KEY
        return Provider("Gemini", settings.RELAY_GEMINI_MODEL, GEMINI_URL, key)
    if settings.RELAY_AI_PROVIDER == "gemini":
        return Provider(
            "Gemini", settings.RELAY_GEMINI_MODEL, GEMINI_URL, settings.RELAY_GEMINI_KEY
        )
    if settings.RELAY_AI_PROVIDER == "compatible":
        return Provider(
            "Chat API",
            os.getenv("RELAY_AI_MODEL", "gpt-4.1-mini"),
            os.getenv("RELAY_AI_URL", "https://api.openai.com/v1/chat/completions"),
            os.getenv("RELAY_AI_KEY", ""),
        )
    return None


def permitted(ws):
    return ws.sandbox or settings.RELAY_AI_REDACTED or settings.RELAY_PERSONAL


def mode(ws):
    if settings.RELAY_EXAMPLES:
        return "Recorded examples + rules"
    provider = configured()
    if not permitted(ws) or not provider:
        return "Rules only"
    if not provider.key:
        return provider.name + " · key required"
    return provider.name + " + rules"


def reserve():
    day = timezone.localdate()
    DailyCalls.objects.get_or_create(day=day)
    if not DailyCalls.objects.filter(day=day, calls__lt=settings.RELAY_AI_DAILY_LIMIT).update(
        calls=F("calls") + 1
    ):
        raise Unavailable("The daily model request limit was reached.")


def structured(provider, prompt, evidence, limit=300, schema=None):
    if settings.RELAY_EXAMPLES:
        from examples.connected.recordings import respond

        return respond(prompt, evidence, schema)
    if not provider.key:
        raise Unavailable("A provider credential is required.")
    if not provider.url.startswith("https://"):
        raise Unavailable("Configure a hosted HTTPS endpoint.")
    body = {
        "model": provider.model,
        "max_tokens": limit,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": prompt},
            {"role": "user", "content": json.dumps(evidence)},
        ],
    }
    if schema is not None:
        body["response_format"] = {
            "type": "json_schema",
            "json_schema": {"name": "relay_response", "strict": True, "schema": schema},
        }
    with httpx.Client(
        timeout=httpx.Timeout(12, connect=3), trust_env=False, follow_redirects=False
    ) as client:
        response = client.post(
            provider.url, headers={"Authorization": "Bearer " + provider.key}, json=body
        )
    if response.status_code in (401, 403) or (
        response.status_code == 400
        and ("API_KEY_INVALID" in response.text or "API key not valid" in response.text)
    ):
        raise KeyRejected("The provider rejected its credential or access scope.")
    if response.status_code == 429:
        raise Unavailable("The provider rate limit was reached.")
    response.raise_for_status()
    data = response.json()
    result = json.loads(data["choices"][0]["message"]["content"])
    usage = data.get("usage") or {}
    if not isinstance(result, dict) or not isinstance(usage, dict):
        raise ValueError("Invalid model output")
    return result, usage


def request_json(provider, prompt, evidence):
    result, usage = structured(provider, prompt, evidence)
    if "question" not in result:
        raise ValueError("Invalid model output")
    result["tokens"] = sum(
        n
        for n in (usage.get("prompt_tokens"), usage.get("completion_tokens"))
        if type(n) is int and n >= 0
    )
    return result


def complete(provider, context, choices):
    return request_json(provider, PROMPT, {"data": context, "allowed": choices})


def recommend(context, choices):
    provider = configured()
    if provider is None:
        return None
    if not provider.key:
        raise Unavailable("A hosted provider credential is required.")
    reserve()
    return complete(provider, context, choices)


def validate(suggestion, facts, choices):
    refs = suggestion["citations"]
    check = suggestion["check"]
    if (
        not isinstance(refs, list)
        or not 1 <= len(refs) <= 3
        or "crm" not in refs
        or not set(refs) <= set(facts)
        or check not in choices
    ):
        raise ValueError("Unsupported evidence or action")
    question = suggestion.get("question")
    if "question" in suggestion:
        validate_question(question)
    return check, list(dict.fromkeys(refs)), question


def validate_question(question):
    if (
        not isinstance(question, str)
        or not re.fullmatch(r"[A-Za-z][A-Za-z ,.'’-]{10,218}\?", question)
        or re.search(
            r"\b(delete|retry|replay|merge|update|write|resend|create|approve|execute|ignore|password|token|credential|secret|click|visit|send|disable)\b",
            question,
            re.I,
        )
    ):
        raise ValueError("Unsupported model question")
    return question
