# Toolkit migration notes: 0.3.x → 0.4.0

These changes apply to both the Python and TypeScript agent toolkits.
Refresh cached/generated tool schemas and update hand-written tool arguments.
The CHANGELOGs ([Python](python/CHANGELOG.md), [TypeScript](typescript/CHANGELOG.md))
open with the full list of breaking changes; this page details the ones that
need the most care.

## Checklist

- **TypeScript:** use Node.js 20.20.2 or later.
- **TypeScript:** pass objects, not JSON strings, for `result_payload`,
  `payload` (mission events), `json_schema` (insights) and `dynamic_variables`
  (scheduled calls).
- Remove the optional API-error reporting options: `friction_endpoint` /
  `friction_enabled` (Python) or `frictionEndpoint` / `frictionEnabled` and the
  `FrictionReporter` import (TypeScript).
- Remove calls and saved plans that use the removed tools:
  `list_fine_tuning_jobs`, `create_fine_tuning_job`, `get_fine_tuning_job`,
  `list_messages`, `update_e911_address`, `update_mission_step`. To keep using
  the Cloud Storage tools, enable the opt-in storage option.
- Update hard-coded arguments for the re-pointed tools (10DLC, Verify profiles,
  E911, port-out, voice clones/designs, toll-free verification, text-to-speech,
  presigned URLs). Their parameters now match the real API.
- Apply the three changes below.

## SIM data usage: rename the required argument

`get_sim_card_data_usage` now requires `filter_sim_card_id`, replacing
`sim_card_id`. This is a caller-facing rename, **not a backwards-compatible
alias**. The default REST query conversion emits `filter[sim_card_id]`, which
is the nested filter consumed by the Wireless service. A top-level
`sim_card_id` does not provide the promised SIM scoping.

```json
{"filter_sim_card_id": "your-sim-card-id"}
```

Do not keep sending the old key: the executor is not a general schema validator
and does not translate it into the corrected filter. Regenerate callers rather
than relying on a runtime validation error for the old argument.

## MDR reports: use arrays, not scalar enum strings

For `create_usage_report`, change `directions: "inbound"` to
`directions: ["inbound"]`, and `record_types: "completed"` to
`record_types: ["completed"]`. Both optional filters are now declared as arrays
of enum strings, matching the source DTO's collection shape.

```json
{
  "start_date": "2026-11-01T00:00:00Z",
  "end_date": "2026-11-02T00:00:00Z",
  "directions": ["inbound", "outbound"],
  "record_types": ["completed"]
}
```

Existing enum strings are unchanged. This correction does not establish deployed
enum-case coercion or guarantee how every API mapper handles legacy scalar values.
The service also imposes date/time and report-window constraints; these examples
are argument-shape examples, not executed report requests.

## Verify: delivery type now selects the channel route

The public `verify_phone` arguments remain `phone_number`, `verify_profile_id`,
optional `type`, and optional `timeout_secs`. Only `phone_number` and
`verify_profile_id` are required. No caller rename is needed.

| `type` argument | POST route (relative to `/v2`) |
| --- | --- |
| omitted or `"sms"` | `/verifications/sms` |
| `"call"` | `/verifications/call` |
| `"whatsapp"` | `/verifications/whatsapp` |

The deprecated collection POST `/verifications` ignores body `type` and always
selects SMS. The toolkit no longer uses it.
`type` is a routing argument and is removed from the JSON body; the remaining
arguments are passed through without inserting optional body defaults.

```json
{
  "phone_number": "+15555550123",
  "verify_profile_id": "your-verify-profile-id",
  "type": "call",
  "timeout_secs": 120
}
```

This selects `/verifications/call` with only `phone_number`,
`verify_profile_id`, and `timeout_secs` in the request body. Omitting `type`
still selects SMS. Unsupported strings (including `flashcall`), incorrect case,
empty strings, and non-string values (including explicit null) return a local
JSON error with no HTTP request. In TypeScript, omit the property rather than
setting `type: undefined`.

## Delivery is not guaranteed by routing alone

Valid channel dispatch does not guarantee delivery: the Verify API still
applies its own checks (E.164 format, account status, daily limits, destination
restrictions and rate limits) and needs a usable Verify profile. Optional API
features such as custom codes and call extensions are not exposed by the
toolkit.

## Known limitations

`update_assistant`, `list_portout_events`, `get_sim_card_data_usage`,
`create_usage_report` and `get_usage_report` call method/path pairs that are
not yet in the public OpenAPI spec. They are kept because the API serves them,
but their request and response contracts may change.
