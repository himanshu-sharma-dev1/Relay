"""Synthetic dispatch ledger shared by the standalone shop and read-only MCP example."""

ORDERS = {
    "PKG-104": {"state": "In transit", "as_of": "2026-11-03T11:30:00Z", "eta": "2026-11-05"},
    "PKG-205": {"state": "Delivered", "as_of": "2026-11-04T08:20:00Z", "eta": "2026-11-04"},
    "PKG-356": {"state": "Held for review", "as_of": "2026-11-05T09:00:00Z", "eta": None},
}


def lookup(reference):
    item = ORDERS.get(reference)
    return {"reference": reference, "synthetic": True, **item} if item else {}


if __name__ == "__main__":
    from mcp.server.fastmcp import FastMCP
    from mcp.types import ToolAnnotations

    server = FastMCP("Parcel sandbox")

    @server.tool(
        annotations=ToolAnnotations(readOnlyHint=True, destructiveHint=False, openWorldHint=False)
    )
    def order_status(reference: str) -> dict:
        """Look up one fictional parcel in the dispatch ledger."""
        return lookup(reference)

    server.run(transport="stdio")
