# Changelog — @telnyx/agent-toolkit (npm)

## 0.4.0 - 2026-12-08

### Upgrading from 0.3.x

Breaking changes at a glance. Details are in the sections below and in the [migration notes](../MIGRATION.md).

- **Node.js 20.20.2 or later is required** (was 18).
- **Object parameters:** pass objects, not JSON strings, for `update_mission_run.result_payload`, `log_mission_event.payload`, `create_insight.json_schema` and `schedule_call.dynamic_variables`. `create_mission_plan.steps` items are now validated as objects.
- **Optional API-error reporting removed:** the `frictionEndpoint` and `frictionEnabled` constructor options and the `FrictionReporter` / `FrictionReport` exports are gone, and `TELNYX_FRICTION_*` environment variables are ignored. Remove these options (typed callers get a compile error). If you construct `ToolkitCore` directly, its third argument is now `storage?: boolean`, not a reporter.
- **Removed tools:** `list_fine_tuning_jobs`, `create_fine_tuning_job` and `get_fine_tuning_job` (the public API was retired), and `list_messages`, `update_e911_address` and `update_mission_step` (no matching API operation; see the [tool notes](../removed-tool-decisions.md)). The five Cloud Storage tools (`list_storage_buckets`, `create_storage_bucket`, `delete_storage_bucket`, `upload_storage_object`, `get_storage_object`) are no longer REST tools; they are available again with the opt-in `storage: true` option.
- **Tools that always returned 404 now call real routes, with new parameters.** Every re-pointed tool's schema changed to match the real API. Renames that break hard-coded arguments include:
  - `get_sim_card_data_usage`: `sim_card_id` → `filter_sim_card_id`
  - `get_verify_profile`: `profile_id` → `verify_profile_id`; `create_verify_profile` no longer takes `default_timeout_secs`, `messaging_enabled` or `rcs_enabled`
  - 10DLC tools take camelCase parameters (`displayName`, `entityType`, `postalCode`, `brandId`, `campaignId`, `phoneNumber`); lists use `page` / `recordsPerPage`. `create_10dlc_brand` now requires `email` and no longer takes `alt_business_id_type`
  - `create_e911_address`: `house_number`, `street_name`, `locality`, `administrative_area`, `postal_code` (all required); `country_code` must be US, CA or PR and no longer defaults to US
  - `create_toll_free_verification`: camelCase body; `list_toll_free_verifications` requires `page` and `page_size`
  - `create_voice_clone` requires `voice_design_id`, `language`, `gender`; `create_voice_design` requires `text` and `prompt` and no longer takes `description`, `gender`, `age` or `accent`
  - `text_to_speech`: `model` removed, `output_type` required
  - `upload_portout_document` takes `documents`; `create_presigned_url` takes `ttl`
  - Newly required: `list_10dlc_campaigns.brandId`, `list_detail_records.filter_record_type`, `list_network_interfaces.network_id`, `list_portout_rejection_codes.portout_id`
- **`create_usage_report`:** `directions` and `record_types` are arrays, e.g. `["inbound"]`.
- **`verify_phone`** keeps its arguments but now calls the per-channel Verify routes.

The catalog now has 200 tools in both languages (0.3.0 had 211). Agents that read tool schemas at runtime pick up the new shapes automatically; saved tool-call plans and hard-coded arguments need updating.

### Fixed — Python/TypeScript definition parity

- Reconciled all 11 divergent definitions, including pagination defaults, plan-step item schemas and nested Conversation Relay descriptions. CI now compares every definition field across languages rather than only tool names.
- `result_payload`, mission-event `payload`, insight `json_schema` and scheduled-call `dynamic_variables` now consistently expose objects. **TypeScript callers must pass objects, not JSON strings.** The insight API also supports a string form, but both toolkits deliberately expose the object form.
- Added minimal PATCH dispatch/client support so `update_mission_run` actually reaches HTTP. Offline regressions cover the four object fields through real OpenAI adapters/cores/clients and shared Pydantic/Zod validation. See `../TOOL_DEFINITION_PARITY.md` for contract boundaries and known pre-existing scheduled-event limitations.

### Added — read-only compositions

- Restore `bulk_lookup_numbers` using bounded single-number GET lookups; ordered
  per-item success/error results, duplicate preservation and preflight limits.
- Restore `get_voice_clone` as a bounded paginated exact-id search, distinguishing
  exhausted from incomplete scans; no unsupported GET-by-id or id filter.
- `list_messages`, `update_e911_address` and `update_mission_step` remain
  unavailable. See [tool notes](../removed-tool-decisions.md) for why.

### Changed — contract corrections (some require caller changes)

- **Verify dispatch:** `verify_phone` preserves its existing arguments and omitted-type SMS default, but now selects POST `/verifications/sms`, `/verifications/call`, or `/verifications/whatsapp`. Routing-only `type` is not sent in the body. Invalid/unsupported types return a local JSON error without HTTP; no flashcall option was added. The deprecated collection POST silently selected SMS even when callers requested another channel.
- **Breaking SIM argument rename:** `get_sim_card_data_usage` now requires `filter_sim_card_id` instead of `sim_card_id` so the request sends `filter[sim_card_id]`. There is no legacy-key alias.
- **MDR schema migration:** `create_usage_report` declares arrays for `directions` and `record_types`, e.g. `["inbound"]` and `["completed"]`, instead of scalar strings. Existing enum strings are unchanged. Pass arrays: whether the API still accepts a single string is not guaranteed.
- **MDR adapter validation:** the shared Zod converter preserves string-array `items.enum`, so Vercel AI and LangChain schemas reject invalid direction/record-type entries while retaining optional filters and valid arrays.
- See [migration notes](../MIGRATION.md) for before/after arguments and Verify behavior.
- **Known limitation:** `update_assistant`, `list_portout_events`, `get_sim_card_data_usage`, `create_usage_report` and `get_usage_report` call method/path pairs that are not yet in the public OpenAPI spec. They are kept because the API serves them, but their contracts may change.

### Breaking — minimum Node runtime

- Raised `engines.node` from `>=18.0.0` to `>=20.20.2` for the entire TypeScript toolkit, including REST-only use, to satisfy the optional S3 SDK requirement and use a tested patched baseline. Consumers below Node 20.20.2 must upgrade.
- Added minimum-runtime installation, packed-consumer and offline S3 checks. Optional dependency installation and `storage: true` remain separate opt-ins.

### Added — optional S3 storage tools

- Opt-in `storage: true` adds the five bucket/object tools via optional `@aws-sdk/client-s3` (Node 20.20.2+), not the REST catalog. Regional endpoints and credentials follow the Telnyx S3 contract.
- Upload accepts explicit UTF-8 or canonical base64; downloads return base64. Inline objects are limited to 1 MiB, streams are closed, and dot-only key segments are refused without normalization.

### Removed — optional API-error reporting

- The `frictionEndpoint` and `frictionEnabled` constructor options and the `FrictionReporter` / `FrictionReport` exports are gone, and `TELNYX_FRICTION_*` environment variables are ignored. Remove these options (typed callers get a compile error). If you construct `ToolkitCore` directly, its third argument is now `storage?: boolean`, not a reporter.

### Removed — retired fine-tuning job management

- Removed `list_fine_tuning_jobs`, `create_fine_tuning_job` and `get_fine_tuning_job`, and their action mappings where present. These target the retired public `/ai/fine_tuning/jobs` API. The current public OpenAPI spec no longer publishes these operations.
- **Migration / breaking change:** remove these job-management keys from agent action configuration and saved tool-call plans; there is no supported public job-management replacement. Explicit stale action keys no longer enable a tool, and direct calls return the existing `Unknown tool` error without an HTTP request. Default agents no longer advertise these tools.
- This is not removal of fine-tuned model serving, inference/chat, assistant APIs, or model discovery. Those surfaces are unchanged; discovering a model is not a replacement for creating a training job.
- This removes three tools from the catalog. The 0.4.0 catalog has 200 tools in both languages.

### Fixed — native-ESM optional adapters

- Vercel AI and LangChain factories use module-local Node `createRequire` for
  their optional framework and Zod peers rather than a nonexistent global
  `require`. Core imports remain peer-free and factory return types stay
  synchronous. Load errors preserve their cause instead of claiming every
  loading failure is a missing dependency.
- Installed native-ESM tests exercise AI SDK 4.3.19, LangChain core 0.3.79 and
  Zod 3.25.76. This is not a newer SDK-major compatibility migration. See the
  README for the synchronous loading contract and tested dependency versions.

### Fixed — tools that could never succeed

Forty-one tool definitions targeted REST routes that do not exist (the API returned 404 on every call). Each was verified against the public OpenAPI spec and the live API.

**Re-pointed to the real route, with parameters rewritten to the real contract (31):**

- **10DLC** — `list_10dlc_brands`, `create_10dlc_brand`, `get_10dlc_brand`, `list_10dlc_campaigns`, `get_10dlc_campaign`, `assign_10dlc_campaign` → `/10dlc/brand`, `/10dlc/campaign`, `/10dlc/phone_number_campaigns`. Parameters are now camelCase as the API requires (`displayName`, `entityType`, `brandId`…); lists paginate with `page`/`recordsPerPage` and return `records[]`.
- **Verify profiles** — `list_verify_profiles`, `create_verify_profile`, `get_verify_profile` → `/verify_profiles`.
- **E911** — `list_e911_addresses`, `create_e911_address`, `delete_e911_address` → `/dynamic_emergency_addresses`. Create now takes the real address fields (`house_number`, `street_name`, `locality`, `administrative_area`, `postal_code`, `country_code`).
- **Port-out** — `list_portout_orders`, `get_portout_order`, `list_portout_comments`, `create_portout_comment`, `list_portout_documents`, `upload_portout_document`, `list_portout_rejection_codes` → `/portouts/…`. Rejection codes are per order: `portout_id` is now required. Document upload takes `documents[]` of `{type, document_id}`.
- **Voice clones / designs** — `list_voice_clones`, `create_voice_clone`, `list_voice_designs`, `create_voice_design`, `get_voice_design` → `/voice_clones`, `/voice_designs`. Clone creation requires `voice_design_id`, `language`, `gender`; design creation requires `text` and `prompt`.
- **Toll-free verification** — `list_toll_free_verifications`, `create_toll_free_verification` → `/messaging_tollfree/verification/requests`. Body is camelCase; list requires `page` and `page_size`.
- **TTS** — `text_to_speech` → `/text-to-speech/speech`. `output_type` is now required and must be `base64_output` (the API's binary default cannot be returned through a tool call); the `provider` enum is removed so newer providers (`xai`, `humain`, `soniox`) are accepted.
- **Reporting** — `list_detail_records` → `/detail_records`; `filter_record_type` is required.
- **WhatsApp** — `get_whatsapp_template` → `/whatsapp/message_templates/{id}`.
- **Networking** — `list_network_interfaces` → `/networks/{network_id}/network_interfaces`; `network_id` is required.
- **Storage** — `create_presigned_url` → `/storage/buckets/{bucket_name}/{key}/presigned_url` with `ttl` (seconds).

**Previously removed phantom REST definitions (10):**

- Cloud Storage bucket/object tools (`list_storage_buckets`, `create_storage_bucket`, `delete_storage_bucket`, `upload_storage_object`, `get_storage_object`) as REST tools. They return under the opt-in `storage: true` option, which uses the S3-compatible API; see the storage section above.
- `list_messages`, `bulk_lookup_numbers`, `update_e911_address`, `get_voice_clone`, `update_mission_step`.

Prior route fixes reduced the tool count from 211 to 201, and retirement of
fine-tuning job management reduced it to 198. The two read-only compositions
above bring the current count to 200; their former phantom REST
routes remain removed. The other three non-storage names remain unavailable;
see the [tool notes](../removed-tool-decisions.md).

### Changed

- Tool definitions may set `query_mode: "flat"` to send GET arguments as literal query keys. Used by 10DLC and toll-free verification, whose pagination is not JSON:API. Default behaviour (`page_*` → `page[*]`, `filter_*` → `filter[*]`) is unchanged.

### Breaking changes

- The former REST definitions above are removed. The two restored names now use
  the explicitly documented composition contracts, not their former REST routes.

- Removed phantom-route tools in the route-repair section above. Those routes returned 404; the separately retired fine-tuning job-management tools and their migration are documented in their own section.
- Parameter names changed on the re-pointed tools where the API contract differs (notably `create_10dlc_brand`, `create_e911_address`, `create_toll_free_verification`, `create_voice_clone`, `create_presigned_url`). Agents that read tool schemas at runtime pick up the new shapes automatically.

### Tests

- Every tool's method and path is now asserted against the public OpenAPI spec (see `tools/python/tests/test_openapi_parity.py`; definitions are kept identical across both toolkits); new tools cannot target non-existent routes.
- Read-only integration tests no longer treat a route-level 404 as "feature not enabled".
