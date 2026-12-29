"""Record a LangChain Core execution without making a model call."""

import os

from langchain_core.runnables import RunnableLambda
from relay_sdk import Client
from relay_sdk.langchain import RelayCallback


def normalize(text):
    return text.strip().lower()


def route(text):
    return "Dispatch" if "parcel" in text else "Review"


def main():
    client = Client(os.environ["RELAY_TRACE_KEY"])
    pipeline = RunnableLambda(normalize).with_config(run_name="Normalize") | RunnableLambda(
        route
    ).with_config(run_name="Route")
    with client.trace("LangChain routing") as trace:
        team = pipeline.invoke(
            "My parcel is delayed",
            config={"callbacks": [RelayCallback(trace)], "run_name": "Fielddesk"},
        )
    print(team, trace.receipt["trace_id"] if trace.receipt else trace.error)


if __name__ == "__main__":
    main()
