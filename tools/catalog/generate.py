#!/usr/bin/env python3
"""Generate the Python and TypeScript tool catalogs from tools/catalog/tools.json.

Usage:  python3 tools/catalog/generate.py

Writes (and overwrites):
  tools/python/telnyx_agent_toolkit/shared/tool_definitions.py
  tools/typescript/src/shared/tool-definitions.ts
and rewrites tools/catalog/tools.json in canonical formatting.

Standard library only. Each package keeps its own copy of the data, so nothing
is read from outside the package at runtime.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

CATALOG_DIR = Path(__file__).resolve().parent
TOOLS_DIR = CATALOG_DIR.parent
MANIFEST = CATALOG_DIR / "tools.json"
PY_OUT = (
    TOOLS_DIR / "python" / "telnyx_agent_toolkit" / "shared" / "tool_definitions.py"
)
TS_OUT = TOOLS_DIR / "typescript" / "src" / "shared" / "tool-definitions.ts"

REQUIRED_KEYS = ("name", "description", "parameters", "method", "path", "category")
OPTIONAL_KEYS = {
    "query_mode": {"flat"},
    "execution": {"bulk_lookup_numbers", "get_voice_clone"},
}
METHODS = {"GET", "POST", "PATCH", "PUT", "DELETE"}
INLINE_WIDTH = 72  # scalar-only lists up to this width stay on one line

NOTICE = (
    "GENERATED FILE - DO NOT EDIT. Edit tools/catalog/tools.json, "
    "then run: python3 tools/catalog/generate.py"
)


# ─── Validation ────────────────────────────────────────────────


def load_manifest() -> dict[str, Any]:
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    errors: list[str] = []
    seen: set[str] = set()
    for section in manifest["sections"]:
        if not section.get("title") or not section.get("tools"):
            errors.append(
                f"section {section.get('title')!r}: needs a title and at least one tool"
            )
        for tool in section.get("tools", []):
            name = tool.get("name", "<missing name>")
            missing = [k for k in REQUIRED_KEYS if k not in tool]
            unknown = [
                k for k in tool if k not in REQUIRED_KEYS and k not in OPTIONAL_KEYS
            ]
            if missing:
                errors.append(f"{name}: missing {missing}")
            if unknown:
                errors.append(f"{name}: unknown keys {unknown}")
            for key, allowed in OPTIONAL_KEYS.items():
                if key in tool and tool[key] not in allowed:
                    errors.append(f"{name}: {key} must be one of {sorted(allowed)}")
            if tool.get("method") not in METHODS:
                errors.append(f"{name}: method must be one of {sorted(METHODS)}")
            params = tool.get("parameters", {})
            if (
                params.get("type") != "object"
                or "properties" not in params
                or "required" not in params
            ):
                errors.append(
                    f"{name}: parameters needs type 'object', properties and required"
                )
            if name in seen:
                errors.append(f"{name}: duplicate tool name")
            seen.add(name)
    if errors:
        sys.exit("tools.json is invalid:\n  " + "\n  ".join(errors))
    return manifest


# ─── Literal emitters ──────────────────────────────────────────


def _scalar(value: Any, lang: str) -> str:
    if isinstance(value, bool):
        return (
            ("True" if value else "False")
            if lang == "py"
            else ("true" if value else "false")
        )
    if value is None:
        return "None" if lang == "py" else "null"
    if isinstance(value, (str, int, float)):
        return json.dumps(value, ensure_ascii=False)
    raise TypeError(f"unsupported value {value!r}")


def emit(value: Any, lang: str, level: int, unit: str) -> str:
    """Render ``value`` as a literal; lang is "py", "ts" or "json"."""
    trailing = "" if lang == "json" else ","
    pad, inner = unit * level, unit * (level + 1)
    if isinstance(value, dict):
        if not value:
            return "{}"
        items = [
            f"{inner}{_scalar(k, lang)}: {emit(v, lang, level + 1, unit)}"
            for k, v in value.items()
        ]
        return "{\n" + ",\n".join(items) + trailing + "\n" + pad + "}"
    if isinstance(value, list):
        if not value:
            return "[]"
        if all(not isinstance(v, (dict, list)) for v in value):
            flat = "[" + ", ".join(_scalar(v, lang) for v in value) + "]"
            if len(flat) <= INLINE_WIDTH:
                return flat
        items = [f"{inner}{emit(v, lang, level + 1, unit)}" for v in value]
        return "[\n" + ",\n".join(items) + trailing + "\n" + pad + "]"
    return _scalar(value, lang)


def render_entries(manifest: dict[str, Any], lang: str, unit: str, comment: str) -> str:
    lines: list[str] = []
    for section in manifest["sections"]:
        lines.append(f"{unit}{comment} ─── {section['title']} ───")
        notes = section.get("comment", [])
        lines.extend(f"{unit}{comment} {note}" for note in notes)
        for tool in section["tools"]:
            lines.append(
                f"{unit}{json.dumps(tool['name'])}: {emit(tool, lang, 1, unit)},"
            )
    return "\n".join(lines)


def render_python(manifest: dict[str, Any]) -> str:
    return f'''# {NOTICE}
# ruff: noqa: E501
"""Telnyx REST and composed tool definitions (from tools/catalog/tools.json)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from telnyx_agent_toolkit.shared.constants import ToolDefinition

TOOL_DEFINITIONS: dict[str, ToolDefinition] = {{
{render_entries(manifest, "py", "    ", "#")}
}}
'''


def render_typescript(manifest: dict[str, Any]) -> str:
    return f"""// {NOTICE}
/**
 * Telnyx REST and composed tool definitions (from tools/catalog/tools.json).
 */

import type {{ ToolDefinition }} from "./constants.js";

export const TOOL_DEFINITIONS: Record<string, ToolDefinition> = {{
{render_entries(manifest, "ts", "  ", "//")}
}};
"""


def main() -> None:
    manifest = load_manifest()
    outputs = {
        MANIFEST: emit(manifest, "json", 0, "  ") + "\n",
        PY_OUT: render_python(manifest),
        TS_OUT: render_typescript(manifest),
    }
    for path, text in outputs.items():
        path.write_text(text, encoding="utf-8")
        print(f"wrote {path.relative_to(TOOLS_DIR.parent)}")
    count = sum(len(s["tools"]) for s in manifest["sections"])
    print(f"{count} tools in {len(manifest['sections'])} sections")


if __name__ == "__main__":
    main()
