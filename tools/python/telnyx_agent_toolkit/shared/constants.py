"""Tool definition types for all Telnyx agent tools.

The tool data itself is generated into ``tool_definitions.py`` from
``tools/catalog/tools.json``; edit the manifest, not the generated file.
"""

from __future__ import annotations

from typing import Any, Literal, NotRequired, TypedDict

from telnyx_agent_toolkit.shared.tool_definitions import TOOL_DEFINITIONS

__all__ = ["TOOL_DEFINITIONS", "ToolDefinition", "ToolParameter"]


class ToolParameter(TypedDict, total=False):
    type: str
    description: str
    enum: list[str]
    items: dict[str, str]
    default: Any


class ToolDefinition(TypedDict):
    name: str
    description: str
    parameters: dict[str, Any]
    method: str  # HTTP method
    path: str  # API path
    category: str
    # "flat": send GET args as literal query keys (no page[]/filter[] rewriting).
    # Used by endpoints with non-JSON:API pagination such as 10DLC and toll-free verification.
    query_mode: NotRequired[Literal["flat"]]
    # For compositions, method/path declare the underlying REST dependency.
    execution: NotRequired[Literal["bulk_lookup_numbers", "get_voice_clone"]]
