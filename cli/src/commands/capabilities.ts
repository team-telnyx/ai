/**
 * telnyx-agent capabilities — Self-describing API surface.
 */

import { outputJson } from "../utils/output.ts";

interface Capability {
  name: string;
  description: string;
  actions: string[];
}

const CAPABILITIES: Record<string, Capability[]> = {
  "📱 Messaging": [
    { name: "SMS / MMS", description: "Send, schedule, and manage text and multimedia messages and messaging profiles, including retry-safe idempotency keys for sends (send-sms requires Go CLI v0.34+ when used) and AI detection of non-standard inbound opt-out requests (Go CLI v0.32+)", actions: ["send_sms", "send_mms", "send_sms_from_number_pool", "send_sms_with_alphanumeric_sender", "send_group_mms", "schedule_sms", "check_sms_status", "cancel_scheduled_sms", "list_messaging_profiles", "create_messaging_profile", "get_messaging_profile", "update_messaging_profile", "configure_ai_opt_out_detection", "delete_messaging_profile"] },
  ],
  "📧 Email": [
    { name: "Email", description: "Send or schedule outbound email, manage reusable Liquid templates, and reply to or forward messages received by an email inbox", actions: ["send_email", "forward_email", "reply_email", "reply_all_email", "create_email_template", "get_email_template", "list_email_templates", "update_email_template", "replace_email_template", "delete_email_template", "render_email_template"] },
  ],
  "💬 RCS": [
    { name: "RCS Messaging", description: "Send RCS text messages and check recipient capabilities", actions: ["send_rcs_message", "check_rcs_capabilities"] },
  ],
  "📞 Voice": [
    { name: "Call Control", description: "Make and manage voice calls via SIP connections", actions: ["make_call", "list_connections", "list_voice_connections", "get_voice_connection", "list_active_calls", "list_call_recordings", "get_call_recording", "list_recording_transcriptions", "get_recording_transcription", "answer_call", "hangup_call", "transfer_call", "send_dtmf", "start_recording", "stop_recording", "start_noise_suppression", "stop_noise_suppression", "speak_tts", "bridge_calls", "refer_call", "reject_call", "get_call_status", "answering_machine_detection", "deepfake_detection", "number_masking", "from_display_name", "time_limit", "media_encryption", "transcription", "gather", "stop_gather", "start_playback", "stop_playback", "start_transcription", "stop_transcription", "pause_recording", "resume_recording", "start_forking", "stop_forking", "start_siprec", "stop_siprec", "start_streaming", "stop_streaming", "enqueue", "leave_queue", "send_sip_info", "update_client_state", "add_ai_assistant_messages", "gather_using_ai", "gather_using_audio", "gather_using_speak", "join_ai_assistant", "start_ai_assistant", "stop_ai_assistant", "start_conversation_relay", "stop_conversation_relay", "switch_supervisor_role", "pay"] },
    { name: "Telephony Credentials", description: "Create a short-lived JWT for an existing on-demand telephony credential (requires Telnyx Go CLI v0.30+; JWT is emitted only with --json)", actions: ["create_telephony_credential_token"] },
    { name: "Call Queues", description: "Provision call queues and inspect or remove callers waiting in them", actions: ["create_call_queue", "list_call_queues", "get_call_queue", "list_queued_calls", "get_queued_call", "remove_queued_call"] },
    { name: "Conferences", description: "Discover, create, inspect, and control multi-party conferences and participants", actions: ["create_conference", "get_conference", "list_conferences", "list_conference_participants", "update_conference_participant", "end_conference", "gather_conference_dtmf", "hold_conference_participants", "join_conference", "leave_conference", "mute_conference_participants", "play_conference_audio", "pause_conference_recording", "resume_conference_recording", "start_conference_recording", "stop_conference_recording", "send_conference_dtmf", "speak_to_conference", "stop_conference_audio", "unhold_conference_participants", "unmute_conference_participants"] },
  ],
  "🎥 Rooms": [
    { name: "Room Sessions", description: "Inspect room sessions and participants, end sessions, and moderate participant audio or presence", actions: ["list_room_sessions", "get_room_session", "list_room_participants", "get_room_participant", "end_room_session", "kick_room_participants", "mute_room_participants", "unmute_room_participants"] },
  ],
  "🤝 Meeting Bot": [
    { name: "Meeting Sessions", description: "Create, inspect, and end Meeting Bot sessions; control chat and speech; retrieve transcripts, recordings, summaries, and action items (requires Telnyx Go CLI v0.27+)", actions: ["create_meeting_session", "list_meeting_sessions", "get_meeting_session", "end_meeting_session", "send_meeting_chat", "speak_in_meeting", "stop_meeting_speaking", "get_meeting_transcript", "get_meeting_recordings", "create_meeting_artifact", "list_meeting_artifacts", "get_meeting_artifact"] },
  ],
  "🔢 Numbers": [
    { name: "Phone Numbers", description: "Search, buy, and manage phone numbers", actions: ["list_phone_numbers", "search_phone_numbers", "buy_phone_number"] },
  ],
  "🤖 AI": [
    { name: "Chat Completions", description: "LLM inference via Telnyx AI with optional data-locality region and preferred/strict routing controls (Go CLI v0.32+ when used; executable with telnyx-agent ai-chat)", actions: ["ai_chat"] },
    { name: "Anthropic Messages", description: "Anthropic-compatible LLM inference with optional data-locality region and preferred/strict routing controls (Go CLI v0.32+ when used; executable with telnyx-agent ai-anthropic-message)", actions: ["ai_anthropic_message"] },
    { name: "Embeddings", description: "Generate text embeddings (executable with telnyx-agent ai-embed)", actions: ["ai_embed"] },
    { name: "Assistants", description: "Create, manage, execute, evaluate, version, schedule, and generate unapplied instruction suggestions for AI assistants; configure repeatable A2A delegation agents and abnormal-end voice fallback destinations with Telnyx Go CLI v0.32+, start business-initiated WhatsApp conversations with Go CLI v0.33+, and set insight models or stored-conversation PII redaction with Go CLI v0.34+ (redacted assistants cannot be used for SMS/WhatsApp)", actions: ["list_ai_assistants", "create_ai_assistant", "get_ai_assistant", "update_ai_assistant", "delete_ai_assistant", "configure_ai_assistant_a2a_agents", "set_ai_assistant_fallback_destination", "set_ai_assistant_insight_model", "set_ai_assistant_pii_redaction", "create_ai_assistant_test", "get_ai_assistant_test", "update_ai_assistant_test", "list_ai_assistant_tests", "delete_ai_assistant_test", "list_ai_assistant_test_suites", "get_ai_assistant_version", "list_ai_assistant_versions", "update_ai_assistant_version", "delete_ai_assistant_version", "promote_ai_assistant_version", "enhance_ai_assistant_instructions", "chat_ai_assistant", "send_ai_assistant_sms", "send_ai_assistant_whatsapp", "trigger_ai_assistant_test_run", "get_ai_assistant_test_run", "list_ai_assistant_test_runs", "add_ai_assistant_tool", "remove_ai_assistant_tool", "test_ai_assistant_tool", "create_ai_assistant_scheduled_event", "get_ai_assistant_scheduled_event", "list_ai_assistant_scheduled_events", "cancel_ai_assistant_scheduled_event"] },
    { name: "AI Tools", description: "Create, retrieve, update, list, and delete reusable AI tools for assistants", actions: ["create_ai_tool", "get_ai_tool", "update_ai_tool", "list_ai_tools", "delete_ai_tool"] },
    { name: "AI MCP Servers", description: "Create, retrieve, update, list, and delete MCP server configurations for AI tools", actions: ["create_ai_mcp_server", "get_ai_mcp_server", "update_ai_mcp_server", "list_ai_mcp_servers", "delete_ai_mcp_server"] },
    { name: "AI Conversations", description: "Create, retrieve, list, update, add messages to, inspect messages for, and delete AI assistant conversations", actions: ["create_ai_conversation", "get_ai_conversation", "list_ai_conversations", "list_ai_conversation_messages", "update_ai_conversation", "add_ai_conversation_message", "delete_ai_conversation"] },
    { name: "AI Collections", description: "Provision RAG collections, ingest and manage collection sources, and retrieve ranked document chunks", actions: ["create_ai_collection", "get_ai_collection", "list_ai_collections", "update_ai_collection", "delete_ai_collection", "create_ai_collection_source", "list_ai_collection_sources", "delete_ai_collection_source", "replace_ai_collection_sources", "search_ai_collection"] },
    { name: "Agent Gateway", description: "Create Agent Gateway instances on WireGuard interfaces; inspect available models; configure OpenAPI APIs and MCP servers", actions: ["create_agent_gateway", "get_agent_gateway", "list_agent_gateways", "delete_agent_gateway", "retrieve_agent_gateway_models", "create_agent_gateway_api", "update_agent_gateway_api", "list_agent_gateway_apis", "delete_agent_gateway_api", "create_agent_gateway_mcp_server", "update_agent_gateway_mcp_server", "list_agent_gateway_mcp_servers", "delete_agent_gateway_mcp_server"] },
    { name: "AI Memory", description: "Create namespaces and asynchronously ingest or remember persistent profile facts, then retrieve operation status, recall ranked memories, or read a summary", actions: ["create_ai_memory_namespace", "list_ai_memory_namespaces", "get_ai_memory_operation_status", "ingest_ai_memory_profile", "remember_ai_memory_profile", "recall_ai_memory_profile", "get_ai_memory_profile_summary"] },
    { name: "AI Sandboxes", description: "Create and manage GPU-backed container sandboxes and execs with state, snapshot logs, metrics, pagination, and explicit termination/kill confirmation (requires Telnyx Go CLI v0.39+; no file, stdin, WebSocket attach, or output-streaming wrapper)", actions: ["create_ai_sandbox", "list_ai_sandboxes", "get_ai_sandbox", "wait_ai_sandbox", "get_ai_sandbox_logs", "get_ai_sandbox_metrics", "terminate_ai_sandbox", "run_ai_sandbox_exec", "get_ai_sandbox_exec", "list_ai_sandbox_execs", "kill_ai_sandbox_exec"] },
  ],
  "🌐 Web Intelligence": [
    { name: "Web Search", description: "Search the live web and retrieve clean page content", actions: ["web_search", "web_contents"] },
    { name: "Deep Research", description: "Synthesize cited answers from multiple web sources, synchronously or as a background task", actions: ["web_research", "get_web_research_status"] },
  ],
  "🔊 Text-to-Speech": [
    { name: "Speech Synthesis", description: "Generate audio from text via Telnyx and third-party TTS providers (telnyx, aws, azure, minimax, inworld, rime, resemble, fishaudio, humain, xai); Telnyx supports voice speed, response format, and Bayan PCM sampling-rate controls", actions: ["generate_speech"] },
    { name: "Voice Catalog", description: "List available TTS voices, optionally filtered by provider (telnyx, aws, azure, minimax, inworld, rime, resemble, fishaudio, humain, xai)", actions: ["list_voices"] },
    { name: "Voice Clones", description: "List, create, update, delete, upload, and download sample audio for voice clones; uploaded-voice cloning requires an explicit consent acknowledgement", actions: ["list_voice_clones", "create_voice_clone", "update_voice_clone", "delete_voice_clone", "create_voice_clone_from_upload", "download_voice_clone_sample"] },
  ],
  "🎤 Speech-to-Text": [
    { name: "Transcription", description: "Transcribe hosted audio files to text via the OpenAI-compatible transcription endpoint, with model and language options", actions: ["ai_audio_transcribe"] },
    { name: "Providers", description: "List available speech-to-text providers and service types", actions: ["list_stt_providers"] },
  ],
  "📠 Fax": [
    { name: "Fax", description: "Discover, send, and manage inbound and outbound faxes", actions: ["list_faxes", "send_fax", "check_fax_status", "cancel_fax", "refresh_fax_media_url"] },
  ],
  "📡 IoT": [
    { name: "SIM Cards", description: "List, inspect, enable, and disable IoT SIM cards and observe asynchronous actions", actions: ["list_sim_cards", "retrieve_sim_card", "enable_sim_card", "disable_sim_card", "retrieve_sim_card_action", "list_sim_card_actions"] },
  ],
  "🗄️ Storage": [
    { name: "SQL Databases", description: "Run parameterized SQL against a Telnyx Storage SQL database", actions: ["run_storage_sql_query"] },
  ],
  "🔍 Lookup": [
    { name: "Number Lookup", description: "Carrier and caller ID lookups", actions: ["lookup_number"] },
  ],
  "✅ Verify": [
    { name: "Phone Verification", description: "Send and verify phone codes (2FA)", actions: ["verify_phone", "verify_code", "create_verify_profile"] },
    { name: "Verification Send", description: "Trigger a verification via SMS, call, flashcall, or WhatsApp", actions: ["send_verification_sms", "send_verification_call", "send_verification_flashcall", "send_verification_whatsapp"] },
    { name: "Verification Check", description: "Submit a code for verification or check verification status", actions: ["verify_code", "check_verification_status"] },
  ],
  "🔐 Networking": [
    { name: "WireGuard VPN", description: "Create private networks and WireGuard tunnels, and retrieve a peer's client configuration", actions: ["create_network", "create_wireguard_interface", "create_wireguard_peer", "get_wireguard_peer_config"] },
  ],
  "⚡ Edge Compute": [
    { name: "Edge Functions", description: "Pair Telnyx AI workflows with Telnyx Edge Compute. telnyx-agent now provides an executable handoff and prefers API-key auth for agent use when supported by telnyx-edge.", actions: ["see_guides_edge_compute"] },
    { name: "Deployment Handoff", description: "Use team-telnyx/ai for orchestration patterns and telnyx-edge for deploy, secrets, bindings, and lifecycle management.", actions: ["telnyx_edge_ship", "telnyx_edge_secrets", "telnyx_edge_bindings"] },
    { name: "Edge CLI Bridge", description: "Thin executable handoff from telnyx-agent into telnyx-edge for real MCP and webhook starting points.", actions: ["edge_doctor", "setup_edge_mcp", "setup_edge_webhook"] },
    { name: "Stateful Actors", description: "Per-entity stateful workloads on Edge Compute (Beta). Single-threaded, per-name, persisted. No external database needed for carts, sessions, call legs, chat rooms.", actions: ["telnyx_edge_new_func_actor", "telnyx_edge_actors_list", "telnyx_edge_types"] },
  ],
  "📋 10DLC Compliance": [
    { name: "10DLC Registration", description: "Register brands and campaigns for US A2P messaging", actions: ["create_10dlc_brand", "create_10dlc_campaign", "assign_10dlc_number"] },
  ],
  "💰 Account": [
    { name: "Balance", description: "Check account balance and billing", actions: ["get_balance"] },
  ],
  "💳 Payments": [
    { name: "x402 Crypto Payments", description: "Fund account with USDC on Base blockchain via x402 protocol", actions: ["get_payment_quote", "submit_payment"] },
  ],
  "🔄 Porting": [
    { name: "Number Porting", description: "Check portability, create and manage port-in orders, upload/discover documents, and track requirements", actions: ["check_portability", "list_porting_orders", "create_porting_order", "get_porting_order", "update_porting_order", "submit_porting_order", "cancel_porting_order", "activate_porting_order", "list_porting_phone_numbers", "attach_porting_document", "list_porting_documents", "list_documents", "get_document", "upload_document", "list_porting_requirements"] },
    { name: "Port-Out", description: "List and inspect Port-Out activity, authorize or reject orders, and create or list comments", actions: ["list_portout_orders", "get_portout_order", "list_portout_rejection_codes", "update_portout_status", "create_portout_comment", "list_portout_comments"] },
  ],
  "💬 WhatsApp": [
    { name: "WhatsApp Business", description: "Send text, template, media, interactive, location, reaction, sticker, contact, and video WhatsApp messages; manage business accounts, phone numbers, and the full template lifecycle", actions: ["setup_whatsapp", "send_whatsapp_message", "send_whatsapp_audio", "send_whatsapp_document", "send_whatsapp_image", "send_whatsapp_interactive", "send_whatsapp_location", "send_whatsapp_reaction", "send_whatsapp_sticker", "send_whatsapp_contacts", "send_whatsapp_video", "list_whatsapp_templates", "create_whatsapp_template", "get_whatsapp_template", "update_whatsapp_template", "delete_whatsapp_template", "verify_whatsapp_number", "manage_whatsapp_profile"] },
  ],
};

const COMPOSITE_COMMANDS = [
  { name: "telnyx-agent setup-sms", description: "Zero to SMS: creates messaging profile, buys number, assigns it" },
  { name: "telnyx-agent send-sms", description: "Send SMS/MMS from an E.164 number, alphanumeric sender, or messaging-profile number pool; --idempotency-key requires Go CLI v0.34+" },
  { name: "telnyx-agent send-sms", description: "Send an SMS or MMS message (pass --media-url to send MMS); --idempotency-key requires Go CLI v0.34+" },
  { name: "telnyx-agent email-send", description: "Send or schedule outbound email with multiple recipients, bodies, templates, and attachments" },
  { name: "telnyx-agent email-forward", description: "Forward an email inbox message to caller-supplied recipients" },
  { name: "telnyx-agent email-reply", description: "Reply to the Reply-To or From address of an email inbox message" },
  { name: "telnyx-agent email-reply-all", description: "Reply to all de-duplicated recipients of an email inbox message" },
  { name: "telnyx-agent create-email-template", description: "Create a reusable Liquid email template with validated variable schema" },
  { name: "telnyx-agent get-email-template", description: "Retrieve one reusable Liquid email template by ID" },
  { name: "telnyx-agent list-email-templates", description: "List reusable Liquid email templates with filters and cursor pagination" },
  { name: "telnyx-agent update-email-template", description: "Update selected fields on a reusable Liquid email template" },
  { name: "telnyx-agent replace-email-template", description: "Patch a reusable Liquid email template through the upstream replace compatibility route" },
  { name: "telnyx-agent delete-email-template", description: "Permanently delete a reusable Liquid email template with explicit confirmation" },
  { name: "telnyx-agent render-email-template", description: "Render a reusable Liquid email template against validated JSON variables" },
  { name: "telnyx-agent list-messaging-profiles", description: "List messaging profiles with name filters and pagination" },
  { name: "telnyx-agent create-messaging-profile", description: "Create a messaging profile with explicit destination and AI opt-out detection controls (Go CLI v0.32+)" },
  { name: "telnyx-agent get-messaging-profile", description: "Retrieve one messaging profile by ID" },
  { name: "telnyx-agent update-messaging-profile", description: "Update one or more fields on a messaging profile, including AI opt-out detection (Go CLI v0.32+)" },
  { name: "telnyx-agent delete-messaging-profile", description: "Delete a messaging profile by ID with explicit confirmation" },
  { name: "telnyx-agent fax-send", description: "Send a fax using a fax application connection and a media URL or uploaded media name" },
  { name: "telnyx-agent list-faxes", description: "Discover inbound and outbound faxes with date, direction, number, and pagination controls" },
  { name: "telnyx-agent fax-status", description: "Retrieve the latest status and useful details for one fax" },
  { name: "telnyx-agent fax-cancel", description: "Cancel an outbound fax that is queued, processed, originated, or sending" },
  { name: "telnyx-agent fax-refresh", description: "Refresh the expired temporary media URL for an inbound fax" },
  { name: "telnyx-agent send-group-mms", description: "Send a group MMS to multiple recipients (--to comma-separated E.164 numbers) with an optional idempotency key" },
  { name: "telnyx-agent schedule-sms", description: "Schedule an SMS for future delivery at a given ISO 8601 time" },
  { name: "telnyx-agent sms-status", description: "Check SMS delivery status, or cancel a scheduled message with --cancel" },
  { name: "telnyx-agent rcs-send", description: "Send a text message from an RCS agent" },
  { name: "telnyx-agent rcs-capabilities", description: "Check the RCS features available for a recipient" },
  { name: "telnyx-agent setup-voice", description: "Zero to voice: creates SIP connection, buys number, assigns it" },
  { name: "telnyx-agent create-telephony-credential-token", description: "Create a JWT for an on-demand telephony credential (Go CLI v0.30+; output is sensitive and requires --json)" },
  { name: "telnyx-agent setup-iot", description: "Zero to IoT: lists SIMs, creates group, activates SIM" },
  { name: "telnyx-agent list-sim-cards", description: "List IoT SIM cards with filters and pagination" },
  { name: "telnyx-agent retrieve-sim-card", description: "Retrieve one IoT SIM card by ID" },
  { name: "telnyx-agent enable-sim-card", description: "Request asynchronous enablement of an IoT SIM card" },
  { name: "telnyx-agent disable-sim-card", description: "Request asynchronous disablement of an IoT SIM card" },
  { name: "telnyx-agent retrieve-sim-card-action", description: "Retrieve the status and details of an asynchronous SIM card action" },
  { name: "telnyx-agent list-sim-card-actions", description: "List asynchronous SIM card actions with status, type, SIM, bulk-action, and pagination filters" },
  { name: "telnyx-agent setup-ai", description: "Zero to AI assistant: creates assistant, buys number, wires them together" },
  { name: "telnyx-agent ai-chat", description: "Create an OpenAI-compatible chat completion via Telnyx AI inference; --region/--mode data locality requires Go CLI v0.32+" },
  { name: "telnyx-agent ai-anthropic-message", description: "Create an Anthropic-compatible message response via Telnyx AI inference; --region/--mode data locality requires Go CLI v0.32+" },
  { name: "telnyx-agent ai-embed", description: "Create OpenAI-compatible embeddings for text or a JSON array of texts" },
  { name: "telnyx-agent create-agent-gateway", description: "Create an Agent Gateway instance on an existing WireGuard interface" },
  { name: "telnyx-agent get-agent-gateway", description: "Retrieve one Agent Gateway instance by ID" },
  { name: "telnyx-agent list-agent-gateways", description: "List Agent Gateway instances with pagination" },
  { name: "telnyx-agent delete-agent-gateway", description: "Delete an Agent Gateway instance after explicit --confirm acknowledgement" },
  { name: "telnyx-agent retrieve-agent-gateway-models", description: "List the model aliases and inference prices served by an Agent Gateway instance" },
  { name: "telnyx-agent create-agent-gateway-api", description: "Add an OpenAPI REST API as Agent Gateway MCP tools" },
  { name: "telnyx-agent update-agent-gateway-api", description: "Update an Agent Gateway REST API configuration" },
  { name: "telnyx-agent list-agent-gateway-apis", description: "List REST APIs configured on an Agent Gateway" },
  { name: "telnyx-agent delete-agent-gateway-api", description: "Delete an Agent Gateway REST API after explicit --confirm acknowledgement" },
  { name: "telnyx-agent create-agent-gateway-mcp-server", description: "Add an MCP server to an Agent Gateway" },
  { name: "telnyx-agent update-agent-gateway-mcp-server", description: "Update an Agent Gateway MCP server configuration" },
  { name: "telnyx-agent list-agent-gateway-mcp-servers", description: "List MCP servers configured on an Agent Gateway" },
  { name: "telnyx-agent delete-agent-gateway-mcp-server", description: "Delete an Agent Gateway MCP server after explicit --confirm acknowledgement" },
  { name: "telnyx-agent list-ai-assistants", description: "List AI assistant configurations" },
  { name: "telnyx-agent create-ai-assistant", description: "Create an AI assistant from a name and instructions, with optional model/voice settings, repeatable A2A agents, an abnormal-end fallback destination, insight model, and stored-conversation PII redaction (A2A/fallback require Go CLI v0.32+; insight/PII controls require v0.34+ when used)" },
  { name: "telnyx-agent get-ai-assistant", description: "Retrieve one AI assistant by ID" },
  { name: "telnyx-agent update-ai-assistant", description: "Update an AI assistant and create a new version, including repeatable A2A agents, explicit A2A clearing, an abnormal-end fallback destination, insight model, and stored-conversation PII redaction (A2A/fallback require Go CLI v0.32+; insight/PII controls require v0.34+ when used)" },
  { name: "telnyx-agent delete-ai-assistant", description: "Delete an AI assistant with explicit confirmation" },
  { name: "telnyx-agent create-ai-assistant-test", description: "Create an assistant evaluation definition with a destination, instructions, and rubric" },
  { name: "telnyx-agent get-ai-assistant-test", description: "Retrieve one assistant evaluation definition" },
  { name: "telnyx-agent update-ai-assistant-test", description: "Update an assistant evaluation definition without running it" },
  { name: "telnyx-agent list-ai-assistant-tests", description: "List assistant evaluation definitions with filters and pagination" },
  { name: "telnyx-agent delete-ai-assistant-test", description: "Delete an assistant evaluation definition with explicit confirmation" },
  { name: "telnyx-agent list-ai-assistant-test-suites", description: "List available assistant evaluation suite names" },
  { name: "telnyx-agent get-ai-assistant-version", description: "Retrieve one saved assistant version" },
  { name: "telnyx-agent list-ai-assistant-versions", description: "List saved versions for an assistant" },
  { name: "telnyx-agent update-ai-assistant-version", description: "Update a non-main saved assistant version" },
  { name: "telnyx-agent delete-ai-assistant-version", description: "Delete a non-main saved assistant version with explicit confirmation" },
  { name: "telnyx-agent promote-ai-assistant-version", description: "Promote a saved assistant version to production with explicit confirmation" },
  { name: "telnyx-agent create-ai-assistant-scheduled-event", description: "Schedule a future phone call or SMS for an AI assistant" },
  { name: "telnyx-agent get-ai-assistant-scheduled-event", description: "Retrieve one scheduled event by assistant and event IDs" },
  { name: "telnyx-agent list-ai-assistant-scheduled-events", description: "List and filter scheduled events for an AI assistant" },
  { name: "telnyx-agent cancel-ai-assistant-scheduled-event", description: "Cancel a pending scheduled event, or remove its record, with explicit confirmation" },
  { name: "telnyx-agent enhance-ai-assistant-instructions", description: "Generate suggested instruction improvements without applying them; preserves the raw response body (requires Telnyx Go CLI v0.30+)" },
  { name: "telnyx-agent create-ai-conversation", description: "Create an AI conversation for assistant messages" },
  { name: "telnyx-agent get-ai-conversation", description: "Retrieve one AI conversation by ID" },
  { name: "telnyx-agent list-ai-conversations", description: "List AI conversations with generated filters" },
  { name: "telnyx-agent list-ai-conversation-messages", description: "List persisted messages and tool calls for one AI conversation" },
  { name: "telnyx-agent update-ai-conversation", description: "Update metadata for an AI conversation" },
  { name: "telnyx-agent add-ai-conversation-message", description: "Add a message to an AI conversation" },
  { name: "telnyx-agent delete-ai-conversation", description: "Delete an AI conversation with explicit confirmation" },
  { name: "telnyx-agent create-ai-collection", description: "Create an AI RAG collection, optionally with initial source objects" },
  { name: "telnyx-agent get-ai-collection", description: "Retrieve one AI RAG collection by its slug" },
  { name: "telnyx-agent list-ai-collections", description: "List AI RAG collections with page controls" },
  { name: "telnyx-agent update-ai-collection", description: "Update AI RAG collection name or description by UUID" },
  { name: "telnyx-agent delete-ai-collection", description: "Delete an AI RAG collection by UUID with explicit confirmation" },
  { name: "telnyx-agent create-ai-collection-source", description: "Attach and ingest a content source in an AI RAG collection" },
  { name: "telnyx-agent list-ai-collection-sources", description: "List content sources attached to an AI RAG collection" },
  { name: "telnyx-agent delete-ai-collection-source", description: "Delete one AI RAG collection source with explicit confirmation" },
  { name: "telnyx-agent replace-ai-collection-sources", description: "Replace all AI RAG collection sources with explicit confirmation" },
  { name: "telnyx-agent search-ai-collection", description: "Search ranked RAG document chunks in an AI collection, or omit --query to list its document catalog" },
  { name: "telnyx-agent create-ai-memory-namespace", description: "Create a persistent AI memory namespace" },
  { name: "telnyx-agent list-ai-memory-namespaces", description: "List persistent AI memory namespaces" },
  { name: "telnyx-agent get-ai-memory-operation-status", description: "Retrieve an asynchronous AI memory write operation status" },
  { name: "telnyx-agent ingest-ai-memory-profile", description: "Asynchronously ingest a session into a persistent AI memory profile" },
  { name: "telnyx-agent remember-ai-memory-profile", description: "Asynchronously store a distilled fact in a persistent AI memory profile" },
  { name: "telnyx-agent recall-ai-memory-profile", description: "Recall ranked facts from a persistent AI memory profile" },
  { name: "telnyx-agent get-ai-memory-profile-summary", description: "Retrieve a persistent AI memory profile's precomputed summary" },
  { name: "telnyx-agent create-ai-sandbox", description: "Create a GPU-backed AI sandbox from a public linux/amd64 image with required GPU type/count and optional argv, environment, tags, timeout, network, and idempotency controls (Go CLI v0.39+)" },
  { name: "telnyx-agent list-ai-sandboxes", description: "List AI sandboxes with name, repeated state, JSON tag-filter, and pagination controls" },
  { name: "telnyx-agent get-ai-sandbox", description: "Retrieve one AI sandbox by ID" },
  { name: "telnyx-agent wait-ai-sandbox", description: "Long-poll an AI sandbox for its current or terminated state" },
  { name: "telnyx-agent get-ai-sandbox-logs", description: "Retrieve paginated main-process log snapshots; this wrapper does not stream output" },
  { name: "telnyx-agent get-ai-sandbox-metrics", description: "Retrieve AI sandbox CPU, memory, disk, and network metrics over an RFC 3339 range" },
  { name: "telnyx-agent terminate-ai-sandbox", description: "Terminate an AI sandbox after explicit --confirm acknowledgement" },
  { name: "telnyx-agent run-ai-sandbox-exec", description: "Start a JSON argv command in a running AI sandbox with optional environment, timeout, workdir, and idempotency controls" },
  { name: "telnyx-agent get-ai-sandbox-exec", description: "Retrieve an AI sandbox exec, optionally long-polling for completion" },
  { name: "telnyx-agent list-ai-sandbox-execs", description: "List sandbox execs with repeated status and pagination filters" },
  { name: "telnyx-agent kill-ai-sandbox-exec", description: "Signal an AI sandbox exec after explicit --confirm acknowledgement" },
  { name: "telnyx-agent web-search", description: "Search the web with domain, country, freshness, safe-search, and live-crawl controls" },
  { name: "telnyx-agent web-contents", description: "Retrieve clean HTML, Markdown, or metadata for up to 20 URLs" },
  { name: "telnyx-agent web-research", description: "Start deep web research and return an answer or asynchronous task ID" },
  { name: "telnyx-agent web-research-status", description: "Retrieve the status, answer, and citations for a background research task" },
  { name: "telnyx-agent chat-ai-assistant", description: "Send a chat turn through an existing AI assistant conversation" },
  { name: "telnyx-agent send-ai-assistant-sms", description: "Start or continue an AI assistant conversation over SMS" },
  { name: "telnyx-agent send-ai-assistant-whatsapp", description: "Start a business-initiated WhatsApp conversation through an AI assistant (requires Telnyx Go CLI v0.33+)" },
  { name: "telnyx-agent trigger-ai-assistant-test-run", description: "Trigger immediate execution of an existing AI assistant test" },
  { name: "telnyx-agent get-ai-assistant-test-run", description: "Retrieve detailed execution results for one AI assistant test run" },
  { name: "telnyx-agent list-ai-assistant-test-runs", description: "List and filter execution history for an AI assistant test" },
  { name: "telnyx-agent test-ai-assistant-tool", description: "Execute a webhook tool with arguments and dynamic variables in an assistant context" },
  { name: "telnyx-agent add-ai-assistant-tool", description: "Attach an existing shared AI tool to an AI assistant" },
  { name: "telnyx-agent remove-ai-assistant-tool", description: "Detach a shared AI tool from an AI assistant" },
  { name: "telnyx-agent create-ai-tool", description: "Create a reusable AI tool for attachment to assistants" },
  { name: "telnyx-agent get-ai-tool", description: "Retrieve a reusable AI tool by ID" },
  { name: "telnyx-agent update-ai-tool", description: "Update the configuration of a reusable AI tool" },
  { name: "telnyx-agent list-ai-tools", description: "List reusable AI tools with filters and pagination" },
  { name: "telnyx-agent delete-ai-tool", description: "Delete a reusable AI tool after explicit confirmation" },
  { name: "telnyx-agent create-ai-mcp-server", description: "Create an AI MCP server configuration" },
  { name: "telnyx-agent get-ai-mcp-server", description: "Retrieve an AI MCP server configuration by ID" },
  { name: "telnyx-agent update-ai-mcp-server", description: "Update an AI MCP server configuration" },
  { name: "telnyx-agent list-ai-mcp-servers", description: "List AI MCP server configurations with filters and pagination" },
  { name: "telnyx-agent delete-ai-mcp-server", description: "Delete an AI MCP server configuration after explicit confirmation" },
  { name: "telnyx-agent setup-wireguard", description: "Zero to VPN: creates network, WireGuard interface, peer — outputs ready-to-use WG config" },
  { name: "telnyx-agent get-wireguard-peer-config", description: "Retrieve a peer WireGuard configuration (Go CLI v0.30+; output is sensitive and requires --json)" },
  { name: "telnyx-edge ship", description: "Deploy an Edge Compute function with the dedicated telnyx-edge CLI (referenced by the Edge Compute guide)" },
  { name: "telnyx-agent edge-doctor", description: "Validate Edge Compute handoff prerequisites and point to the next concrete telnyx-edge steps" },
  { name: "telnyx-agent setup-edge-mcp", description: "Concrete MCP-on-Edge handoff: points to the real example and deploy command via telnyx-edge" },
  { name: "telnyx-agent setup-edge-webhook", description: "Concrete webhook-on-Edge handoff: points to the real example and deploy command via telnyx-edge" },
  { name: "telnyx-agent setup-verify", description: "Zero to verification: creates a verify profile (no number bought — OTPs use Telnyx's managed pool) — outputs test command" },
  { name: "telnyx-agent verify-send", description: "Trigger a verification via SMS, call, flashcall, or WhatsApp — returns verification ID" },
  { name: "telnyx-agent verify-check", description: "Submit a code for verification (--code) or retrieve the current verification status" },
  { name: "telnyx-agent setup-10dlc", description: "Zero to A2P: creates 10DLC brand, campaign, optional number assignment" },
  { name: "telnyx-agent setup-porting", description: "Zero to porting: checks portability, creates porting order, lists requirements, optionally submits" },
  { name: "telnyx-agent list-porting-orders", description: "List port-in orders with core filters, phone-number inclusion, sorting, and pagination" },
  { name: "telnyx-agent get-porting-order", description: "Retrieve one porting order by ID" },
  { name: "telnyx-agent update-porting-order", description: "Update references, FOC settings, documents, messaging, and post-port number configuration" },
  { name: "telnyx-agent submit-porting-order", description: "Confirm and submit a draft porting order" },
  { name: "telnyx-agent cancel-porting-order", description: "Cancel a porting order after explicit --confirm acknowledgement" },
  { name: "telnyx-agent activate-porting-order", description: "Activate all numbers in a US FastPort order after explicit --confirm acknowledgement (irreversible)" },
  { name: "telnyx-agent attach-porting-document", description: "Attach an existing Telnyx document resource to a porting order" },
  { name: "telnyx-agent list-porting-documents", description: "List documents attached to a porting order with type filters and pagination" },
  { name: "telnyx-agent list-documents", description: "List uploaded documents with metadata filters and pagination" },
  { name: "telnyx-agent get-document", description: "Retrieve one uploaded document by ID" },
  { name: "telnyx-agent upload-document", description: "Upload from a public URL, Base64 content, or local file; link it to a service within 30 minutes" },
  { name: "telnyx-agent list-portout-orders", description: "List Port-Out orders with generated filters and pagination" },
  { name: "telnyx-agent get-portout-order", description: "Retrieve one Port-Out order by ID" },
  { name: "telnyx-agent list-portout-rejection-codes", description: "List rejection codes eligible for a Port-Out order" },
  { name: "telnyx-agent update-portout-status", description: "Authorize or reject a Port-Out order after explicit --confirm acknowledgement" },
  { name: "telnyx-agent create-portout-comment", description: "Create a comment on a Port-Out order" },
  { name: "telnyx-agent list-portout-comments", description: "List comments on a Port-Out order" },
  { name: "telnyx-agent tts", description: "Generate speech from text across providers with optional Telnyx voice speed, response format, and Bayan PCM sampling-rate controls; returns base64-encoded audio data" },
  { name: "telnyx-agent tts-voices", description: "List available TTS voices, optionally filtered by provider (telnyx, aws, azure, minimax, inworld, rime, resemble, fishaudio, humain, xai)" },
  { name: "telnyx-agent list-voice-clones", description: "List voice clones with optional model, name, provider, pagination, and sorting filters" },
  { name: "telnyx-agent create-voice-clone", description: "Create a voice clone from an existing voice-design request body" },
  { name: "telnyx-agent update-voice-clone", description: "Update a voice clone's name, gender, or language" },
  { name: "telnyx-agent delete-voice-clone", description: "Permanently delete a voice clone with explicit confirmation" },
  { name: "telnyx-agent create-voice-clone-from-upload", description: "Create a voice clone from uploaded audio after explicit consent acknowledgement" },
  { name: "telnyx-agent download-voice-clone-sample", description: "Download a voice clone's WAV sample to a local file" },
  { name: "telnyx-agent setup-whatsapp", description: "Zero to WhatsApp: lists WABA, buys number, initializes & verifies, sets profile" },
  { name: "telnyx-agent whatsapp-send", description: "Send text, template, media, interactive, location, reaction, stickers, contacts, or video over WhatsApp" },
  { name: "telnyx-agent whatsapp-templates", description: "List, create, retrieve, update, or delete WhatsApp message templates (deletion requires --confirm)" },
  { name: "telnyx-agent stt", description: "Transcribe audio to text (speech-to-text) — accepts an audio URL and returns the transcript with optional language, model, and keyword biasing" },
  { name: "telnyx-agent stt", description: "Transcribe audio to text (speech-to-text) — accepts a hosted audio file URL and returns the transcript with optional model and language selection" },
  { name: "telnyx-agent stt-providers", description: "List available speech-to-text providers, optionally filtered by provider name or service type" },
  { name: "telnyx-agent status", description: "Account health overview — balance, numbers, profiles, connections" },
  { name: "telnyx-agent capabilities", description: "This command — lists all available API capabilities" },
  { name: "telnyx-agent call-dial", description: "Make an outbound call via Call Control (AMD, deepfake detection, recording optional)" },
  { name: "telnyx-agent call-control", description: "Call Control actions: answer, hangup, transfer, DTMF, recording, noise suppression, speak (TTS), bridge, refer, reject, gather, playback, transcription, forking, siprec, streaming, enqueue, send-sip-info, update-client-state, AI assistant lifecycle/messages/gather/join, Conversation Relay, supervisor roles, and payment collection" },
  { name: "telnyx-agent call-pay", description: "Securely collect, charge, or tokenize payment details over DTMF on an active call" },
  { name: "telnyx-agent call-status", description: "Get the status of a call by call-control-id" },
  { name: "telnyx-agent create-call-queue", description: "Provision a named call queue for Call Control enqueue actions" },
  { name: "telnyx-agent list-call-queues", description: "List provisioned call queues with pagination" },
  { name: "telnyx-agent get-call-queue", description: "Retrieve one call queue by name" },
  { name: "telnyx-agent list-queued-calls", description: "List calls waiting in one call queue" },
  { name: "telnyx-agent get-queued-call", description: "Retrieve one queued call by queue name and Call Control ID" },
  { name: "telnyx-agent remove-queued-call", description: "Remove an inactive queued call after explicit confirmation" },
  { name: "telnyx-agent list-call-recordings", description: "List post-call recordings with exact call filters and pagination" },
  { name: "telnyx-agent get-call-recording", description: "Retrieve one post-call recording by ID" },
  { name: "telnyx-agent list-recording-transcriptions", description: "List recording transcriptions by recording or creation range" },
  { name: "telnyx-agent get-recording-transcription", description: "Retrieve one recording transcription by ID" },
  { name: "telnyx-agent create-conference", description: "Create a multi-party conference from an active Call Control leg" },
  { name: "telnyx-agent get-conference", description: "Retrieve one conference by ID" },
  { name: "telnyx-agent list-conferences", description: "Discover conferences with name/status filters and pagination" },
  { name: "telnyx-agent list-conference-participants", description: "List and filter participants in a conference" },
  { name: "telnyx-agent conference-control", description: "Control conference membership, mute/hold state, media, DTMF, recording, supervisor roles, and lifecycle" },
  { name: "telnyx-agent create-meeting-session", description: "Create a Meeting Bot session and join or schedule a supported meeting URL" },
  { name: "telnyx-agent list-meeting-sessions", description: "List Meeting Bot sessions, optionally filtered by status" },
  { name: "telnyx-agent get-meeting-session", description: "Retrieve one Meeting Bot session by ID" },
  { name: "telnyx-agent end-meeting-session", description: "End or cancel Meeting Bot participation while retaining the persisted session record" },
  { name: "telnyx-agent send-meeting-chat", description: "Send a chat message into an active Meeting Bot session" },
  { name: "telnyx-agent speak-in-meeting", description: "Speak text in a Meeting Bot session, optionally interrupting current playback" },
  { name: "telnyx-agent stop-meeting-speaking", description: "Stop active text-to-speech playback in a Meeting Bot session" },
  { name: "telnyx-agent get-meeting-transcript", description: "Retrieve cursor-paginated transcript segments, with optional long polling" },
  { name: "telnyx-agent get-meeting-recordings", description: "Retrieve recordings for a Meeting Bot session" },
  { name: "telnyx-agent create-meeting-artifact", description: "Request asynchronous summary or action-items artifact generation" },
  { name: "telnyx-agent list-meeting-artifacts", description: "List artifacts generated for a Meeting Bot session" },
  { name: "telnyx-agent get-meeting-artifact", description: "Retrieve one Meeting Bot artifact by session and artifact IDs" },
  { name: "telnyx-agent list-voice-connections", description: "List voice connections across connection types with filters and pagination" },
  { name: "telnyx-agent get-voice-connection", description: "Retrieve the high-level details of one voice connection" },
  { name: "telnyx-agent list-active-calls", description: "List active calls for a voice connection with pagination" },
  { name: "telnyx-agent list-room-sessions", description: "List room sessions with room, active-state, participant, and pagination controls" },
  { name: "telnyx-agent get-room-session", description: "Retrieve one room session, optionally including its participants" },
  { name: "telnyx-agent list-room-participants", description: "List participants in one room session with context and pagination controls" },
  { name: "telnyx-agent get-room-participant", description: "Retrieve one room participant by ID" },
  { name: "telnyx-agent end-room-session", description: "End a room session and remove all of its current participants" },
  { name: "telnyx-agent kick-room-participants", description: "Remove selected participants from a room session" },
  { name: "telnyx-agent mute-room-participants", description: "Mute selected participants in a room session" },
  { name: "telnyx-agent unmute-room-participants", description: "Unmute selected participants in a room session" },
  { name: "telnyx-agent list-phone-numbers", description: "List account-owned phone numbers with core filters and pagination" },
  { name: "telnyx-agent search-phone-numbers", description: "Search available phone numbers by country, type, features, location, or number pattern" },
  { name: "telnyx-agent buy-phone-number", description: "Purchase one phone number and optionally assign its connection or messaging profile" },
  { name: "telnyx-agent lookup-number", description: "Look up carrier or caller-name information for an E.164 phone number" },
  { name: "telnyx-agent storage-sql-query", description: "Run SQL with positional parameter bindings against a Telnyx Storage SQL database" },
];

export async function capabilitiesCommand(flags: Record<string, string | boolean>): Promise<void> {
  const jsonOutput = flags.json === true;

  if (jsonOutput) {
    outputJson({
      api_capabilities: CAPABILITIES,
      composite_commands: COMPOSITE_COMMANDS,
      total_tools: Object.values(CAPABILITIES).flat().reduce((sum, c) => sum + c.actions.length, 0),
    });
    return;
  }

  console.log("\n🔧 Telnyx Agent Toolkit — Capabilities");
  console.log("=======================================\n");

  console.log("📦 Composite Commands (one command, full stack):\n");
  for (const cmd of COMPOSITE_COMMANDS) {
    console.log(`  ${cmd.name}`);
    console.log(`    ${cmd.description}\n`);
  }

  console.log("─".repeat(50));
  console.log("\n🛠️  API Capabilities:\n");

  for (const [category, capabilities] of Object.entries(CAPABILITIES)) {
    console.log(`  ${category}`);
    for (const cap of capabilities) {
      console.log(`    ${cap.name} — ${cap.description}`);
      console.log(`      Tools: ${cap.actions.join(", ")}`);
    }
    console.log();
  }

  const total = Object.values(CAPABILITIES).flat().reduce((sum, c) => sum + c.actions.length, 0);
  console.log(`Total: ${total} API tools across ${Object.keys(CAPABILITIES).length} categories\n`);
}
