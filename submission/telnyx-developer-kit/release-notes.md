# Telnyx Developer Kit 0.2.0

Initial release candidate for Codex. It bundles four focused Telnyx skills and
registers the OAuth-authenticated connector at `https://api.telnyx.com/v2/ai/mcp`.

The live connector serves `1.0.0-preview.8`: public docs search, account reads,
and write tools (AI assistants, number routing, SMS/MMS, AI calls). Every write
needs the user's explicit approval, per the guardrails skill. The earlier
five-tool `1.0.0-preview.7` contract stays in this directory as documentation
only. Number Lookup is deferred and cannot be enabled by confirmation. There is
no catch-all API executor and no MCP Apps or embedded UI.

The marketplace remains `NOT_AVAILABLE` until the same immutable connector
image passes staging OAuth, Gateway, key-rotation, clean-install, and endpoint
tests and receives the required human approvals.
