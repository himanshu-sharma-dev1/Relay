"""Local stdio bridge. Inherit the scoped invocation key from the parent process."""

from mcp.server.fastmcp import FastMCP

from .client import Client

server = FastMCP("Relay")


@server.tool()
def relay_status() -> dict:
    """Identify the one published agent this local client is authorized to call."""
    return Client().status()


@server.tool()
def relay_invoke(text: str, request_id: str) -> dict:
    """With explicit user consent, send text to the published Gemini agent. May consume quota. No external delivery. Reuse a stable request ID when retrying identical input."""
    return Client().invoke(text, request_id=request_id)


@server.tool()
def relay_receipt(request_id: str) -> dict:
    """Read a prior result by its request ID without consuming a model call."""
    return Client().receipt(request_id)


def main():
    server.run(transport="stdio")


if __name__ == "__main__":
    main()
