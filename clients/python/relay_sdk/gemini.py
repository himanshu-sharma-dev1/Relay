"""Opt-in wrappers for an existing google.genai.Client. Never copy prompts or responses."""


def _usage(span, response):
    usage = getattr(response, "usage_metadata", None)
    for source, key in (
        ("prompt_token_count", "input"),
        ("candidates_token_count", "output"),
        ("cached_content_token_count", "cached"),
        ("thoughts_token_count", "reasoning"),
    ):
        value = getattr(usage, source, None)
        if type(value) is int and value >= 0:
            span[key] = value


def _total(span):
    if "output" in span:
        span["output"] += span.get("reasoning", 0)


def generate(trace, client, *, model, **kwargs):
    with trace.span("Gemini generation", "model", model=model) as span:
        response = client.models.generate_content(model=model, **kwargs)
        _usage(span, response)
        _total(span)
        return response


def stream(trace, client, *, model, **kwargs):
    with trace.span("Gemini stream", "model", model=model) as span:
        for chunk in client.models.generate_content_stream(model=model, **kwargs):
            try:
                content = chunk.text
            except (AttributeError, ValueError):
                content = None
            if content and "first_token_ms" not in span:
                span["first_token_ms"] = round(trace.elapsed() - span["start"], 3)
            _usage(span, chunk)
            yield chunk
        _total(span)
