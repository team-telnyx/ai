# Pricing knowledge

List prices used by `telnyx-migrate report` to estimate savings. Code does all arithmetic; the optional AI pass only writes prose around the computed numbers.

One file per vendor: `pricing/<vendor>.yaml`, where `<vendor>` is `telnyx` or a competitor id from `competitors/`.

```yaml
vendor: twilio
currency: USD
region: US                 # prices are US list prices unless a rate says otherwise
verified_on: 2026-12-07
sources:
  - https://www.twilio.com/en-us/voice/pricing/us
rates:
  voice_outbound_local_per_min:
    price: 0.014
    source: https://www.twilio.com/en-us/voice/pricing/us
    notes: "Billed per minute, rounded up."
  sms_outbound_per_segment:
    price: 0.0083
    source: https://www.twilio.com/en-us/sms/pricing/us
    notes: "Excludes carrier pass-through fees."
```

Rules:

- For Telnyx, use https://telnyx.com/pricing.md (the canonical rate table linked from https://telnyx.com/llms.txt) as the primary source. Where it lists several options for one service (for example several speech-to-text engines or AMD tiers), use the cheaper published option and name the alternatives in `notes`.
- Only the rate keys below. Omit a key the vendor doesn't sell or doesn't publish; never guess.
- `price` is a number in `currency` per the unit in the key name. Use the lowest published pay-as-you-go tier, not volume or committed discounts.
- Every rate cites the page it came from. Note billing increments (per second vs per minute), what is excluded (carrier fees, platform fees), and conditions.
- Carrier pass-through fees for SMS/MMS are excluded on every vendor, so comparisons stay like-for-like; mention them in notes.
- If a vendor bundles costs differently (for example a per-minute AI agent price that includes speech and LLM), say exactly what the price includes in `notes`.
- `ai_agent_per_min` must also have `includes`: the components the price covers, from `orchestration`, `speech_to_text`, `text_to_speech`, `llm`, `telephony`. The report shows these rows with an asterisk and a footnote saying what each vendor's price covers.

## Rate keys

The customer's usage file uses the same keys, with monthly quantities in the unit after `per_`.

| Key | Unit of usage |
| --- | --- |
| `voice_outbound_local_per_min` | Outbound minutes to US local numbers |
| `voice_inbound_local_per_min` | Inbound minutes on local numbers |
| `voice_inbound_tollfree_per_min` | Inbound minutes on toll-free numbers |
| `sip_trunk_outbound_per_min` | Outbound SIP trunking minutes |
| `sip_trunk_inbound_per_min` | Inbound SIP trunking minutes |
| `sms_outbound_per_segment` | Outbound SMS segments (10DLC long code) |
| `sms_inbound_per_segment` | Inbound SMS segments |
| `mms_outbound_per_message` | Outbound MMS messages |
| `mms_inbound_per_message` | Inbound MMS messages |
| `number_local_per_month` | Local numbers held |
| `number_tollfree_per_month` | Toll-free numbers held |
| `recording_per_min` | Minutes recorded |
| `transcription_per_min` | Minutes transcribed |
| `media_stream_per_min` | Minutes of media streaming |
| `conference_per_participant_min` | Conference participant minutes |
| `amd_per_call` | Calls with answering-machine detection |
| `verify_sms_per_verification` | SMS verifications |
| `lookup_line_type_per_request` | Line-type lookups |
| `ai_agent_per_min` | Voice AI agent minutes |
| `webrtc_client_per_min` | Minutes on calls placed or received by browser and app (WebRTC client SDK) users, per leg |
| `whatsapp_per_message` | WhatsApp messages sent or received through the provider. The provider's own per-message fee only: Meta's conversation or template charges are billed on top by every provider and are excluded, like SMS carrier fees |
| `tts_per_1k_chars` | Text-to-speech characters, in thousands (direct TTS API use; `transcription_per_min` covers speech-to-text minutes) |
