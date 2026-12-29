"""A bounded LangGraph route in the external Support application. No model or write tools."""

import re
from typing import TypedDict

from langchain_core.runnables import RunnableConfig
from langchain_core.tools import tool
from langgraph.graph import END, START, StateGraph
from langsmith import tracing_context

from examples.fielddesk.orders import lookup

RULES = {
    "damage": ("Dispatch", "Request the order ID and a photo within five days of delivery."),
    "shipping": ("Dispatch", "Request the order ID. Escalate a delay after seven working days."),
    "billing": (
        "Billing",
        "Request an invoice reference. Allow two business days and avoid refund promises.",
    ),
    "access": ("Access", "Use the password reset link. Never ask for a password."),
}


class State(TypedDict, total=False):
    signals: list[str]
    parcels: list[str]
    path: list[str]
    intent: str
    parcel: str
    team: str
    note: str


def features(text):
    normalized = text.casefold()
    signals = [
        name
        for name, markers in (
            ("billing", r"\b(?:duplicate|twice|charge[ds]?|invoice|payment|refund)\b"),
            ("access", r"\b(?:login|password|sign in)\b"),
            ("damage", r"\b(?:photo|damaged?|crushed|broken|split)\b"),
            ("shipping", r"\b(?:late|delay(?:ed)?|missing delivery|tracking)\b"),
        )
        if re.search(markers, normalized)
    ]
    if not signals and re.search(r"\b(?:parcel|package|delivery)\b", normalized):
        signals = ["shipping"]
    return {"signals": signals, "parcels": sorted(set(re.findall(r"\bPKG-[0-9]+\b", text.upper())))}


@tool
def parcel_status(reference: str) -> str:
    """Read one order status from the fictional parcel ledger."""
    return lookup(reference).get("state", "Unavailable")


@tool
def routing_policy(intent: str) -> dict:
    """Read the local routing rule for a supported request type."""
    team, note = RULES[intent]
    return {"team": team, "note": note}


def classify(state: State):
    signals = state["signals"]
    intent = signals[0] if len(signals) == 1 and len(state["parcels"]) <= 1 else "review"
    return {"intent": intent, "path": ["classify"]}


def branch(state: State):
    if state["intent"] == "review":
        return "review"
    if state["parcels"] and state["intent"] in ("damage", "shipping"):
        return "parcel"
    return "policy"


def parcel(state: State, config: RunnableConfig):
    status = parcel_status.invoke({"reference": state["parcels"][0]}, config=config)
    return {"parcel": status, "path": [*state["path"], "parcel"]}


def policy(state: State, config: RunnableConfig):
    rule = routing_policy.invoke({"intent": state["intent"]}, config=config)
    return {**rule, "path": [*state["path"], "policy"]}


def review(state: State):
    return {
        "team": "Review",
        "note": "Confirm the issue and one order reference before routing.",
        "path": [*state["path"], "review"],
    }


def recommend(state: State):
    return {"path": [*state["path"], "recommend"]}


def compile_route():
    graph = StateGraph(State)
    for step in (classify, parcel, policy, review, recommend):
        graph.add_node(step)
    graph.add_edge(START, "classify")
    graph.add_conditional_edges("classify", branch, ["review", "policy", "parcel"])
    graph.add_conditional_edges(
        "parcel",
        lambda s: "policy" if s["parcel"] in ("In transit", "Delivered") else "review",
        ["review", "policy"],
    )
    graph.add_edge("policy", "recommend")
    graph.add_edge("review", END)
    graph.add_edge("recommend", END)
    return graph.compile()


GRAPH = compile_route()


def run(text, callback=None):
    # Do not forward the customer message to callbacks or environment-configured tracers.
    with tracing_context(enabled=False):
        result = GRAPH.invoke(
            features(text),
            config={
                "callbacks": [callback] if callback else [],
                "run_name": "Support routing",
                "recursion_limit": 8,
            },
        )
    return {k: result[k] for k in ("intent", "path", "parcel", "team", "note") if k in result}
