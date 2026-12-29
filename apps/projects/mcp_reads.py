"""One trusted, read-only MCP server. No browser-supplied URLs, launch arguments or credentials."""

import asyncio
import json
import os
import sys

from django.conf import settings

from .sources import digest

KEY = "mcp_orders"


class ReadError(Exception):
    pass


async def exchange(reference=None, fingerprint=None):
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client

    server = StdioServerParameters(
        command=sys.executable,
        args=[str(settings.BASE_DIR / "examples" / "fielddesk" / "orders.py")],
        env={"PYTHONUTF8": "1"},
    )
    result = None
    with open(os.devnull, "w") as quiet:
        async with asyncio.timeout(12):
            async with stdio_client(server, errlog=quiet) as (read, write):
                async with ClientSession(read, write) as session:
                    info = await session.initialize()
                    listing = await session.list_tools()
                    tool = next((t for t in listing.tools if t.name == "order_status"), None)
                    if not tool or not tool.annotations or not tool.annotations.readOnlyHint:
                        result = ("denied", None)
                    else:
                        contract = {
                            "server": info.serverInfo.name,
                            "name": tool.name,
                            "input": tool.inputSchema,
                            "output": tool.outputSchema,
                            "read_only": True,
                            "description": tool.description,
                        }
                        if reference is None:
                            result = ("ok", contract)
                        elif fingerprint != digest(contract):
                            result = ("schema_changed", None)
                        else:
                            reply = await session.call_tool(tool.name, {"reference": reference})
                            if reply.isError:
                                result = ("unavailable", None)
                            else:
                                content = reply.structuredContent or json.loads(
                                    reply.content[0].text
                                )
                                result = ("ok", content.get("result", content))
    return result


def request(reference=None, fingerprint=None):
    try:
        status, result = asyncio.run(exchange(reference, fingerprint))
    except TimeoutError:
        raise ReadError("timeout") from None
    except Exception:
        raise ReadError("unavailable") from None
    if status != "ok":
        raise ReadError(status)
    if not isinstance(result, dict) or len(json.dumps(result)) > 8000:
        raise ReadError("malformed")
    return result


def discovery(ws):
    schema = request()
    previous = ws.tool_approvals.filter(key=KEY).first()
    return {
        **schema,
        "schema": schema,
        "fingerprint": digest(schema),
        "previous": previous.schema if previous else None,
        "approved": bool(previous and previous.enabled and previous.schema == schema),
    }


def call(ws, reference):
    trust = ws.tool_approvals.filter(key=KEY, enabled=True).first()
    if not trust:
        raise ReadError("denied")
    return request(reference, digest(trust.schema))
