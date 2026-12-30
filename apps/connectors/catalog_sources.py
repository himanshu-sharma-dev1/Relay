"""Narrow, read-only public catalog adapters. Never fetch a model or execute remote code."""

import json
import re
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path
from time import monotonic

import httpx

SERVICES = ("shopify", "huggingface")
CAPTURES = Path(__file__).resolve().parents[2] / "docs" / "demos" / "evidence"
PRODUCT = """query Product($handle: String!) {
  product(handle: $handle) {
    title handle
    variants(first: 20) {
      nodes { title price { amount currencyCode } availableForSale }
    }
  }
}"""


class SourceError(ValueError):
    """Short, display-safe explanation. Never include an upstream response body."""


def request_json(url, *, query=None, params=None):
    with httpx.stream(
        "POST" if query else "GET",
        url,
        params=params,
        json=query,
        headers={"Accept": "application/json", "User-Agent": "Relay-Checks/0.4"},
        timeout=httpx.Timeout(10, connect=4),
        follow_redirects=False,
        trust_env=False,
    ) as response:
        if response.status_code == 429:
            raise SourceError("The public service is rate limiting requests. Try again later.")
        if response.status_code != 200 or "json" not in response.headers.get("content-type", ""):
            raise SourceError(
                "No public JSON record was available. Check the identifier or use the recorded example."
            )
        data = bytearray()
        for chunk in response.iter_bytes():
            data.extend(chunk)
            if len(data) > 512_000:
                raise SourceError("The record was too large. Choose another item.")
        return json.loads(data)


def require(value, reason="The source is incomplete. No decision was made."):
    if not value:
        raise SourceError(reason)


def field(value):
    require(isinstance(value, str) and value.strip() and len(value) <= 240 and value.isprintable())
    return value


def shopify(*, store="mock.shop", product="sweatpants", variant=1):
    require(
        isinstance(store, str)
        and (store == "mock.shop" or re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,60}[a-z0-9])?", store)),
        "Use mock.shop or just your shop name, without a domain or URL.",
    )
    require(
        isinstance(product, str) and re.fullmatch(r"[a-z0-9][a-z0-9-]{0,139}", product),
        "Choose a product handle, such as sweatpants.",
    )
    require(type(variant) is int and 1 <= variant <= 20, "Select a variant number from 1 to 20.")
    endpoint = (
        "https://mock.shop/api"
        if store == "mock.shop"
        else f"https://{store}.myshopify.com/api/2026-10/graphql.json"
    )
    response = request_json(endpoint, query={"query": PRODUCT, "variables": {"handle": product}})
    require(not response.get("errors"), "The storefront could not provide the complete product.")
    item = response["data"]["product"]
    require(
        item and item["handle"] == product,
        "Product unavailable. Check the store and product handle.",
    )
    variants = item["variants"]["nodes"]
    require(
        isinstance(variants, list) and variant <= len(variants),
        "This variant number is unavailable. Try variant 1.",
    )
    row = variants[variant - 1]
    price = row["price"]
    amount = field(price["amount"])
    code = field(price["currencyCode"])
    require(
        re.fullmatch(r"[0-9]{1,14}(?:\.[0-9]{1,8})?", amount) and re.fullmatch("[A-Z]{3}", code)
    )
    require(type(row["availableForSale"]) is bool)
    return {
        "locator": {"store": store, "product": product, "variant": variant},
        "reference": {
            "product": field(item["title"]),
            "variant": field(row["title"]),
            "price": format(Decimal(amount), "f"),
            "currency": code,
            "available": row["availableForSale"],
        },
    }


def huggingface(*, repo="google-bert/bert-base-uncased"):
    segment = r"[A-Za-z0-9_](?:[A-Za-z0-9._-]{0,94}[A-Za-z0-9_])?"
    require(
        isinstance(repo, str) and re.fullmatch(segment + "/" + segment, repo) and ".." not in repo,
        "Enter a public model ID in owner/model form.",
    )
    info = request_json(
        "https://huggingface.co/api/models/" + repo,
        params=[
            ("expand", key) for key in ["pipeline_tag", "library_name", "gated", "cardData", "sha"]
        ],
    )
    require(info["id"] == repo and re.fullmatch(r"[a-f0-9]{40}", info["sha"]))
    gated = info["gated"]
    require(type(gated) is bool or gated in ("auto", "manual"))
    facts = {"model": repo, "task": field(info["pipeline_tag"]), "gated": gated}
    library = info.get("library_name")
    if library:
        facts["library"] = field(library)
    license_name = (info.get("cardData") or {}).get("license")
    if isinstance(license_name, str) and license_name:
        facts["license"] = field(license_name)
    return {"locator": {"repo": repo}, "reference": facts, "revision": info["sha"]}


def fetch(service, options):
    require(service in SERVICES, "Choose a supported service.")
    args = ("product", "store", "variant") if service == "shopify" else ("repo",)
    inputs = {name: options[name] for name in args if name in options}
    started = monotonic()
    try:
        item = (shopify if service == "shopify" else huggingface)(**inputs)
    except SourceError:
        raise
    except httpx.HTTPError:
        raise SourceError(
            "Unable to reach the service. Retry the public read or use the recorded example."
        ) from None
    except (KeyError, IndexError, TypeError, ValueError, AttributeError, RecursionError):
        raise SourceError(
            "Required source metadata is missing or malformed. No comparison was made."
        ) from None
    return {
        **item,
        "service": service,
        "mode": "live",
        "read_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "ms": round((monotonic() - started) * 1000, 1),
    }


def recording(service):
    require(service in SERVICES, "Choose a supported service.")
    try:
        return json.loads((CAPTURES / (service + ".json")).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise SourceError(
            "The recording is unavailable. Restore the release evidence folder."
        ) from None


def sample(service):
    return {**recording(service)["source"], "mode": "recorded"}


def conflict(item):
    """Build an intentional discrepancy for the exercise, never label it as AI output."""
    draft = dict(item["reference"])
    if item["service"] == "shopify":
        draft["currency"] = "EUR" if draft["currency"] == "USD" else "USD"
        draft["discount"] = "20%"
    else:
        draft["task"] = "summarization" if draft["task"] == "text-generation" else "text-generation"
        draft["context_window"] = 128000
    return draft
