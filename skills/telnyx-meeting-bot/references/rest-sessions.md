# REST-only session request shapes

These examples describe existing Meeting Bot features. They do not authorize
meeting attendance, charges, credential sharing or media generation. Confirm
the user's request, meeting consent and applicable provider permissions first.
Use the skill's idempotency, recovery and privacy rules. A directory listing
does not itself grant an exception to Anthropic's media-generation policy.

## Transport and credentials

The fixed endpoint is `POST https://api.telnyx.com/v2/meeting_sessions`.
Authenticate only with a Telnyx-issued credential for this endpoint. Do not
inherit a base-URL override or follow redirects with credentials. If Telnyx
authentication is missing, do not build or send a secret-bearing avatar request.

For optional Anam avatars, Telnyx receives an Anam-issued key to authenticate
with Anam. Verify permission to delegate it, explain this transfer, and obtain
explicit user authorization. Read only the dedicated
`TELNYX_MEETING_BOT_ANAM_API_KEY` secret supplied for this integration. No
fallback to `ANAM_API_KEY` or another existing provider key is allowed. Missing
or empty values must stop the operation. Never log keys, write secret-bearing
request files, expand them into process arguments or enable shell/HTTP tracing.

## Assistant session

Use an existing assistant in the authorized organization:

```json
{
  "meeting_url": "https://meet.google.com/abc-defg-hij",
  "assistant": {
    "id": "assistant_REPLACE_ME",
    "audio_gate": "half_duplex",
    "leave_on_end": false
  },
  "idempotency_key": "meeting-bot:assistant-operation-id"
}
```

Do not put API secrets, phone numbers or connection IDs in `assistant`. Optional
`dynamic_variables` must be the user's explicitly requested string values, not
extra conversation context. Do not send `barge_in` or `join_at`.

## Avatar session

The literal below is a placeholder, not a usable credential:

```json
{
  "meeting_url": "https://meet.google.com/abc-defg-hij",
  "avatar": {
    "provider": "anam",
    "avatar_id": "avatar_REPLACE_ME",
    "api_key": "DEDICATED_SECRET_FROM_APPROVED_BACKEND_STORE"
  },
  "idempotency_key": "meeting-bot:avatar-operation-id"
}
```

Do not schedule avatar sessions or change avatar mode mid-meeting. For an
explicitly requested combined session, include both objects in a single create
with one stable idempotency key. Do not submit two independent creates.

## Outcome and recovery

Record the returned session ID and request outcome, not raw response bodies.
Poll that session's status. `assistant_state: connected` and
`avatar_state: connected` describe readiness; `joined_at` proves attendance.
After a timeout, reconcile the existing operation before retrying. Keep the
same idempotency key. Never claim a meeting was joined from HTTP success alone.
