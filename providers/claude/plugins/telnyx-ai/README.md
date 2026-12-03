# Telnyx AI

Build with Telnyx AI assistants, inference, embeddings, conversation insights,
and Meeting Bot. This plugin includes product guides and declares the two
hosted MCP servers those guides use.

## Included connectors

| Name | Hosted endpoint | Purpose |
| --- | --- | --- |
| `telnyx` | `https://api.telnyx.com/v2/ai/mcp` | Discover API documentation and work with authorized Telnyx account resources. |
| `meeting_bot` | `https://api.telnyx.com/v2/meeting_bot/mcp` | Manage authorized meeting sessions and their transcripts and artifacts. |

Both servers are declared in `.claude-plugin/plugin.json`. Use these declared
connections rather than installing a separate server or proxy. This plugin
does not run a local MCP server.

Complete authorization through your host's connection settings when prompted.
Do not paste API keys, tokens, or passwords into chat. No credentials are
included in this package. If authorization fails or the required tool is not
available, stop and report that limitation instead of adding an undeclared
server. A connection to one server does not prove access to the other.

The Meeting Bot guide documents `join_meeting`, `get_session`, `list_sessions`,
`get_transcript`, `get_events`, `leave_meeting`, `get_recordings`, `speak`,
`stop_speaking`, `send_chat`, `create_artifact`, `get_artifact`, and
`get_artifacts`. Inspect the connected server's tool list and schemas before
using them; the deployed inventory may change independently of this package.

## Using the guides safely

Read documentation and generate code without making account changes. Account
operations require the user's authorization. Joining a meeting, generating
content, sending a message, or starting a call may incur charges. Do not run
these operations merely to check that the plugin installed.

Meeting attendance requires permission. The meeting bot is observe-only by
default; speaking, sending chat, and other in-meeting changes require an
explicit request. Never bypass waiting rooms or consent requirements.

SDK and REST examples describe Telnyx APIs for application development. An API
for managing an assistant's MCP integrations does not authorize installing a
new MCP server into Claude. Do not infer account access from a code example.

## Data and support

### Credential recipients

Send a Telnyx-issued API key only to `https://api.telnyx.com`. OpenAI-compatible
Telnyx inference uses a Telnyx key, not an OpenAI key. When using an OpenAI SDK
against Telnyx, explicitly supply `TELNYX_API_KEY` as its `api_key`/`apiKey`
and set the documented Telnyx base URL. Do not rely on the SDK's default
`OPENAI_API_KEY` or fall back to any other provider's credential.

The optional Anam avatar integration requires an Anam-issued key supplied
specifically for this plugin as `TELNYX_MEETING_BOT_ANAM_API_KEY` through the
user's backend secret store. Telnyx receives this Anam key in the HTTPS request
to `https://api.telnyx.com/v2/meeting_sessions` and uses it to authenticate the
requested avatar with Anam. Explain this transfer and obtain explicit user
authorization first. Never automatically reuse `ANAM_API_KEY`, read a
credentials file, or forward the whole environment. Stop if the dedicated
value is missing or empty. Do not log the key or include it in process arguments.
Ordinary meetings do not need this integration or its key.

Do not replace a user's browser opener, editor, or password prompt to capture
credentials. Never put credentials in meeting URLs, transcripts, or artifacts.

Authorized connector operations send requests to Telnyx and can read or change
account resources. Meeting operations can process meeting links, participants,
transcripts, recordings, and generated artifacts. Read the relevant tool schema
and confirm the intended action before sending sensitive data.

- [Privacy](https://telnyx.com/privacy-policy)
- [Documentation](https://developers.telnyx.com)
- [Support](https://support.telnyx.com)

## Release notes

Clarified credential recipients, made the optional avatar credential explicitly
opt-in, and added the privacy-policy address to the manifest. No server
implementations were changed.
