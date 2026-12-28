"""Author-time substitutions only. Task inputs always stay separate from instructions."""

import re

from .sources import check

VARIABLE = re.compile(r"\{\{([a-z][a-z0-9_]{0,31})\}\}")


def settings(data, prompt):
    template = data.get("template")
    if template is None:
        return {}
    check(isinstance(template, dict), "Provide a template with values.")
    source = template.get("source")
    values = template.get("values")
    check(
        isinstance(source, str) and 0 < len(source) <= 1200 and isinstance(values, dict),
        "Use up to 1,200 template characters.",
    )
    slots = set(VARIABLE.findall(source))
    remaining = VARIABLE.sub("", source)
    check(
        0 < len(slots) <= 8
        and "{{" not in remaining
        and "}}" not in remaining
        and not slots.intersection({"constructor", "prototype"}),
        "Use up to eight lowercase variable names in double braces.",
    )
    check(values.keys() == slots, "Supply a value for every variable and remove extra keys.")
    check(
        all(
            (type(v) is int and -999999 <= v <= 999999)
            or (isinstance(v, str) and v.strip() and len(v) <= 240 and "\x00" not in v)
            for v in values.values()
        ),
        "Use short nonempty text or integers between −999999 and 999999.",
    )
    rendered = VARIABLE.sub(lambda m: str(values[m[1]]), source).strip()
    check(prompt.strip() == rendered, "Review the rendered instructions before saving.")
    return {"template": {"source": source, "values": values}}
