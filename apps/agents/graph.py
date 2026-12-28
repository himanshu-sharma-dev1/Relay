"""Bounded investigation graph. Only a workspace-bound reader can supply facts."""

from time import monotonic
from typing import TypedDict

import httpx
from langchain_core.tools import StructuredTool
from langgraph.graph import END, START, StateGraph
from langsmith import tracing_context

from apps.investigations.providers import (
    Unavailable,
    configured,
    permitted,
    request_json,
    reserve,
    validate_question,
)

from . import evidence, pipelines
from .intents import Context

READERS = {
    fn.__name__: fn
    for fn in (
        evidence.read_case,
        evidence.read_attempts,
        evidence.retry_guard,
        evidence.read_revisions,
        evidence.shift_totals,
        evidence.find_silent_failures,
        evidence.read_deadlines,
        evidence.read_incidents,
        evidence.check_quality,
        evidence.compare_branches,
        pipelines.read_failures,
        pipelines.read_build,
        pipelines.inspect_jobs,
        pipelines.compare_runs,
        pipelines.build_totals,
    )
}
PLAN_PROMPT = """You are a reliability investigator. A first read is complete. Choose one or two distinct tools from allowed to answer the operator's intent, most useful first. Also ask one short English diagnostic question for the human. The question can ask only for context. Never state facts, request an action, propose writes or include identifiers, numbers, links or credentials. Return only a JSON object with two properties: tools (array of exact tool names) and question (string beginning with What, Which, How, Why, When, Who, Is, Are, Did, Does or Was and ending with a question mark)."""


def bind(ctx, reader):
    def invoke():
        return reader(ctx)

    return StructuredTool.from_function(invoke, name=reader.__name__, description=reader.__doc__)


class State(TypedDict, total=False):
    todo: list
    trace: list
    mode: str
    question: str
    provider: str
    model: str
    tokens: int
    fallback: str
    planningMs: int


def followup(ctx, state, hosted):
    recipe = ctx.recipe
    first = state["trace"][0]
    choices = list(recipe.choices)
    if ctx.intent == "shift" and not ctx.watch:
        choices.remove("read_failures")
    if not first["count"] and ctx.intent in ("case", "safety", "build", "runtimes"):
        return {"todo": []}
    defaults = choices[:2]
    if ctx.intent == "builds" and first["count"] == 0:
        defaults = ["build_totals"]
    if ctx.intent == "shift" and ctx.watch:
        defaults.append("read_failures")
    if not hosted:
        return {"todo": defaults}
    provider = configured()
    if not permitted(ctx.workspace) or not provider or not provider.key:
        return {
            "todo": defaults,
            "mode": "fallback",
            "fallback": "Hosted planning is not enabled in this workspace.",
        }
    started = monotonic()
    result = {"provider": provider.name, "model": provider.model}
    try:
        # Only a supported task, counts, fixed status flags and tool descriptions leave Relay.
        reserve()
        response = request_json(
            provider,
            PLAN_PROMPT,
            {
                "intent": ctx.intent,
                "first_tool": recipe.first,
                "observations": first["signals"],
                "count": first["count"],
                "allowed": {key: READERS[key].__doc__ for key in choices},
            },
        )
        tools = response["tools"]
        if (
            not isinstance(tools, list)
            or not 1 <= len(tools) <= 2
            or any(not isinstance(t, str) or t not in choices for t in tools)
            or len(set(tools)) != len(tools)
        ):
            raise ValueError("Unsupported tool")
        question = validate_question(response["question"])
        if question.split()[0].lower() not in {
            "which",
            "what",
            "how",
            "why",
            "when",
            "who",
            "is",
            "are",
            "did",
            "does",
            "was",
        }:
            raise ValueError("Unsupported question")
        if ctx.intent == "safety" and "retry_guard" not in tools:
            tools.insert(0, "retry_guard")
        result.update(mode="hosted", todo=tools, question=question, tokens=response["tokens"])
    except Unavailable as e:
        result["fallback"] = str(e)
    except httpx.HTTPError:
        result["fallback"] = "The hosted provider was unavailable."
    except (ValueError, KeyError, TypeError, IndexError, AttributeError):
        result["fallback"] = "The planner returned an unsupported tool or question."
    if result.get("fallback"):
        result.update(mode="fallback", todo=defaults)
    return {**result, "planningMs": round((monotonic() - started) * 1000)}


def investigate(ctx: Context, hosted: bool):
    started = monotonic()
    recipe = ctx.recipe
    tools = {name: bind(ctx, READERS[name]) for name in (recipe.first, *recipe.choices)}

    def read(state: State):
        name, *rest = state["todo"]
        before = monotonic()
        value = tools[name].invoke({})
        step = {"tool": name, **value, "ms": round((monotonic() - before) * 1000)}
        return {"todo": rest, "trace": [*state["trace"], step]}

    def decide(state: State):
        return followup(ctx, state, hosted)

    def continue_read(state: State):
        if len(state["trace"]) == 1:
            return "choose"
        return "read" if state["todo"] else END

    graph = StateGraph(State)
    graph.add_node("read", read)
    graph.add_node("choose", decide)
    graph.add_edge(START, "read")
    graph.add_conditional_edges("read", continue_read, ["read", "choose", END])
    graph.add_conditional_edges("choose", lambda s: "read" if s["todo"] else END, ["read", END])
    # A host's unrelated tracing environment must never export workspace state.
    with tracing_context(enabled=False):
        result = graph.compile().invoke(
            {"todo": [recipe.first], "trace": [], "mode": "guided", "tokens": 0},
            config={"recursion_limit": 7},
        )
    result.pop("todo", None)
    for step in result["trace"]:
        step.pop("signals", None)
    return {
        **result,
        "intent": ctx.intent,
        "title": recipe.title,
        "guidance": recipe.guide,
        "runtime": "LangGraph",
        "ms": round((monotonic() - started) * 1000),
    }
