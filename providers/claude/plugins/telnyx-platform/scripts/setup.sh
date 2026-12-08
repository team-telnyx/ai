#!/bin/bash
# SessionStart hook: expose plugin scripts and validate Telnyx API access.

# Make plugin helpers available to the current Claude Code session.
if [[ -n "${CLAUDE_ENV_FILE:-}" ]]; then
  echo "PATH=${CLAUDE_PLUGIN_ROOT:-}/scripts:$HOME/.local/bin:$PATH" >> "$CLAUDE_ENV_FILE"
fi

MISSING_KEY=false
if [[ -n "${TELNYX_API_KEY:-}" ]]; then
  # Commands in this session inherit TELNYX_API_KEY from Claude Code's
  # environment, so it is never copied to the session env file on disk.
  echo "[telnyx-ai:setup] TELNYX_API_KEY found" >&2
else
  MISSING_KEY=true
  echo "[telnyx-ai:setup] WARNING: TELNYX_API_KEY not set." >&2
fi

if [[ "$MISSING_KEY" == "true" ]]; then
  echo ""
  echo "[telnyx-ai] TELNYX_API_KEY is not set, so Telnyx API calls will fail."
  echo ""
  echo "Tell the user to set it themselves, outside this chat, then restart the session:"
  echo "  1. Create or copy an API key at https://portal.telnyx.com/#/app/api-keys"
  echo "  2. Set TELNYX_API_KEY in their own terminal or secret manager (for example: export TELNYX_API_KEY=...)"
  echo ""
  echo "Do not ask for or accept a Telnyx API key in chat, and do not write it to shell startup files"
  echo "(~/.zshrc, ~/.bashrc, fish universal variables) or any other file on the user's behalf."
  echo ""
fi

exit 0
