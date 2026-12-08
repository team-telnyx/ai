# Tool notes: composed tools and unavailable tools

These notes apply to both the Python and TypeScript agent toolkits.

Five tools were removed earlier because the REST routes they called do not
exist in the public [Telnyx OpenAPI spec](https://github.com/team-telnyx/openapi).
Two are back as **composed tools** built from real, read-only API calls. The
other three remain unavailable until a matching tool is added.

| Tool | Status | Why |
| --- | --- | --- |
| `bulk_lookup_numbers` | **Available (composed).** Fans out single lookups to `GET /number_lookup/{phone_number}`. | There is no bulk lookup endpoint. |
| `get_voice_clone` | **Available (composed).** Pages through `GET /voice_clones` and matches the id locally. | There is no get-by-id endpoint or id filter. |
| `list_messages` | **Unavailable.** | `/messages` only supports POST. For messaging reporting, use `list_detail_records` with `filter_record_type="messaging"`. It returns detail records (billing/status fields), not the original message resources. |
| `update_e911_address` | **Unavailable.** | `/dynamic_emergency_addresses/{id}` supports GET and DELETE only. Deleting and re-creating an address is not an update: it changes the address id and can disrupt emergency routing, so the toolkit does not do it for you. |
| `update_mission_step` | **Unavailable.** | The API now documents `PATCH /ai/missions/{mission_id}/runs/{run_id}/plan/steps/{step_id}` for updating a step's `status` and `metadata`. A tool for that narrower operation may be added later; it would not support rewriting a plan. |

## How composed tools work

A composed tool is still one tool and returns one JSON result. Its `method` and
`path` fields name the underlying read-only REST call it uses, not a new
endpoint.

### `bulk_lookup_numbers`

Action: `lookup.bulk_lookup_numbers`.

- `phone_numbers` (required): 1–100 E.164 strings, validated before any request
  is sent. Duplicates are kept and each one is a separate lookup, so **each may
  be charged separately**. No deduplication, retries or normalization.
- `type` (optional): `carrier` or `caller-name`.
- `concurrency` (optional): integer 1–10, default 5.
- Result: `{results: [...], succeeded, failed}` in input order. Each row is
  either `{phone_number, response}` (the unmodified single-lookup response) or
  `{phone_number, error}`. One failed lookup does not discard the others, so
  check each row and the counts.

### `get_voice_clone`

Action: `voice.get_voice_clone`.

- `id` (required): the exact clone id. It is matched locally and never sent in a
  request path or filter.
- `page_size` (optional): integer 1–250, default 100.
- `max_pages` (optional): integer 1–100, default 20. Pages are fetched one at a
  time.
- Results:
  - Found: `{data: <clone object>}`.
  - Searched every page without a match:
    `{data: null, status: "not_found", pages_scanned: N}`.
  - Hit `max_pages` before reaching the last page:
    `{data: null, status: "incomplete", pages_scanned: N}`. **This is not
    "not found"**: raise `max_pages` (up to 100) or `page_size` (up to 250) and try again.
  - Malformed pagination or HTTP errors return the normal `{error: ...}` result.
- The scan is not an atomic snapshot: clones created or deleted while it runs
  may be missed.

## Tests

- Python: `cd tools/python && pytest tests/test_compositions.py`
- TypeScript: `cd tools/typescript && npx tsx tests/compositions.test.ts`

Both run offline and are part of each package's unit-test suite.
