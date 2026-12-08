/**
 * Tool definition types and the permission map for all Telnyx agent tools.
 *
 * The tool data itself is generated into tool-definitions.ts from
 * tools/catalog/tools.json; edit the manifest, not the generated file.
 */

export { TOOL_DEFINITIONS } from "./tool-definitions.js";

export interface ToolParameter {
  type: string | string[];
  description: string;
  enum?: string[];
  items?: Record<string, unknown>;
  default?: unknown;
}

export interface ToolParameters {
  type: "object";
  properties: Record<string, ToolParameter>;
  required: string[];
  anyOf?: Array<{ required: string[] }>;
  [schemaKeyword: string]: unknown;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: ToolParameters;
  method: "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
  path: string;
  category: string;
  /** "flat": send GET args as literal query keys (no page[]/filter[] rewriting). */
  query_mode?: "flat";
  /** method/path declare the underlying REST dependency, not a new route. */
  execution?: "bulk_lookup_numbers" | "get_voice_clone";
}

/**
 * Map from (category, action_key) to tool name for permission filtering.
 */
export const PERMISSION_MAP: Record<string, string> = {
  "messaging.send_sms": "send_sms",
  "messaging.send_rcs_message": "send_rcs_message",
  "messaging.check_rcs_capabilities": "check_rcs_capabilities",
  "messaging.list_messaging_profiles": "list_messaging_profiles",
  "messaging.create_messaging_profile": "create_messaging_profile",
  "numbers.list": "list_phone_numbers",
  "numbers.search": "search_phone_numbers",
  "numbers.buy": "buy_phone_number",
  "account.get_balance": "get_balance",
  "voice.make_call": "make_call",
  "voice.list_connections": "list_connections",
  "voice.add_ai_assistant_messages": "add_ai_assistant_messages",
  "voice.gather_using_ai": "gather_using_ai",
  "voice.gather_using_audio": "gather_using_audio",
  "voice.gather_using_speak": "gather_using_speak",
  "voice.join_ai_assistant": "join_ai_assistant",
  "voice.start_ai_assistant": "start_ai_assistant",
  "voice.stop_ai_assistant": "stop_ai_assistant",
  "voice.start_conversation_relay": "start_conversation_relay",
  "voice.stop_conversation_relay": "stop_conversation_relay",
  "voice.switch_supervisor_role": "switch_supervisor_role",
  "ai.chat": "ai_chat",
  "ai.embed": "ai_embed",
  "ai.list_ai_assistants": "list_ai_assistants",
  "ai.create_ai_assistant": "create_ai_assistant",
  "fax.send_fax": "send_fax",
  "lookup.lookup_number": "lookup_number",
  "lookup.bulk_lookup_numbers": "bulk_lookup_numbers",
  "iot.list_sim_cards": "list_sim_cards",
  "verify.verify_phone": "verify_phone",
  "verify.verify_code": "verify_code",
  "payments.get_payment_quote": "get_payment_quote",
  "payments.submit_payment": "submit_payment",
  "connections.create_credential_connection": "create_credential_connection",
  "connections.get_connection": "get_connection",
  "connections.delete_connection": "delete_connection",
  "connections.update_connection": "update_connection",
  "voice_profiles.list_voice_profiles": "list_voice_profiles",
  "voice_profiles.create_voice_profile": "create_voice_profile",
  "voice_profiles.get_voice_profile": "get_voice_profile",
  "voice_profiles.delete_voice_profile": "delete_voice_profile",
  "numbers.update_phone_number": "update_phone_number",
  "numbers.delete_phone_number": "delete_phone_number",
  "numbers.update_number_voice": "update_number_voice",
  "numbers.update_number_messaging": "update_number_messaging",
  "messaging.get_messaging_profile": "get_messaging_profile",
  "messaging.update_messaging_profile": "update_messaging_profile",
  "messaging.delete_messaging_profile": "delete_messaging_profile",
  "ai.get_assistant": "get_assistant",
  "ai.update_assistant": "update_assistant",
  "ai.delete_assistant": "delete_assistant",
  "ai.list_ai_models": "list_ai_models",
  // 10DLC
  "10dlc.list_10dlc_brands": "list_10dlc_brands",
  "10dlc.create_10dlc_brand": "create_10dlc_brand",
  "10dlc.get_10dlc_brand": "get_10dlc_brand",
  "10dlc.list_10dlc_campaigns": "list_10dlc_campaigns",
  "10dlc.create_10dlc_campaign": "create_10dlc_campaign",
  "10dlc.get_10dlc_campaign": "get_10dlc_campaign",
  "10dlc.assign_10dlc_campaign": "assign_10dlc_campaign",
  // IoT / Wireless
  "iot.get_sim_card": "get_sim_card",
  "iot.enable_sim_card": "enable_sim_card",
  "iot.disable_sim_card": "disable_sim_card",
  "iot.list_sim_card_groups": "list_sim_card_groups",
  "iot.create_sim_card_group": "create_sim_card_group",
  // Verify
  "verify.list_verify_profiles": "list_verify_profiles",
  "verify.create_verify_profile": "create_verify_profile",
  "verify.get_verify_profile": "get_verify_profile",
  // Porting
  "porting.check_portability": "check_portability",
  "porting.list_porting_orders": "list_porting_orders",

  // Porting (extended)
  "porting.get_porting_order": "get_porting_order",
  "porting.update_porting_order": "update_porting_order",
  "porting.delete_porting_order": "delete_porting_order",
  "porting.submit_porting_order": "submit_porting_order",
  "porting.cancel_porting_order": "cancel_porting_order",
  "porting.activate_porting_order": "activate_porting_order",
  "porting.list_porting_phone_numbers": "list_porting_phone_numbers",
  "porting.list_porting_comments": "list_porting_comments",
  "porting.create_porting_comment": "create_porting_comment",
  "porting.list_porting_documents": "list_porting_documents",
  "porting.upload_porting_document": "upload_porting_document",
  "porting.list_porting_events": "list_porting_events",
  "porting.list_porting_exception_types": "list_porting_exception_types",
  "porting.list_allowed_foc_windows": "list_allowed_foc_windows",
  "porting.list_porting_requirements": "list_porting_requirements",
  "porting.list_porting_activation_jobs": "list_porting_activation_jobs",
  "porting.get_porting_activation_job": "get_porting_activation_job",
  "porting.update_porting_activation_job": "update_porting_activation_job",
  "porting.list_porting_loa_configurations": "list_porting_loa_configurations",
  "porting.create_porting_loa_configuration": "create_porting_loa_configuration",
  "porting.get_porting_loa_configuration": "get_porting_loa_configuration",
  "porting.list_porting_reports": "list_porting_reports",
  "porting.create_porting_report": "create_porting_report",
  // Port-Out
  "portout.list_portout_orders": "list_portout_orders",
  "portout.get_portout_order": "get_portout_order",
  "portout.list_portout_comments": "list_portout_comments",
  "portout.create_portout_comment": "create_portout_comment",
  "portout.list_portout_documents": "list_portout_documents",
  "portout.upload_portout_document": "upload_portout_document",
  "portout.list_portout_rejection_codes": "list_portout_rejection_codes",
  "portout.list_portout_events": "list_portout_events",
  // E911
  "e911.list_e911_addresses": "list_e911_addresses",
  "e911.create_e911_address": "create_e911_address",
  // Billing
  "billing.list_billing_groups": "list_billing_groups",
  "billing.create_billing_group": "create_billing_group",
  // Webhooks
  "webhooks.list_webhook_deliveries": "list_webhook_deliveries",
  "webhooks.get_webhook_delivery": "get_webhook_delivery",
  // Networking
  "networking.list_networks": "list_networks",
  "networking.create_network": "create_network",
  // Fax
  "fax.list_faxes": "list_faxes",
  "fax.get_fax": "get_fax",
  "fax.delete_fax": "delete_fax",
  // Storage Objects
  "storage.create_presigned_url": "create_presigned_url",
  // Porting (create)
  "porting.create_porting_order": "create_porting_order",
  // E911 (update/delete)
  "e911.delete_e911_address": "delete_e911_address",
  // Billing (update/delete)
  "billing.update_billing_group": "update_billing_group",
  "billing.delete_billing_group": "delete_billing_group",
  // Networking (update/delete/interfaces)
  "networking.update_network": "update_network",
  "networking.delete_network": "delete_network",
  "networking.list_network_interfaces": "list_network_interfaces",
  // Lookup (bulk)
  // Messages (get single)
  "messaging.get_message": "get_message",
  // Missions
  "missions.create_mission": "create_mission",
  "missions.get_mission": "get_mission",
  "missions.list_missions": "list_missions",
  "missions.create_mission_run": "create_mission_run",
  "missions.get_mission_run": "get_mission_run",
  "missions.update_mission_run": "update_mission_run",
  "missions.create_mission_plan": "create_mission_plan",
  "missions.log_mission_event": "log_mission_event",
  // Insights
  "insights.create_insight": "create_insight",
  "insights.get_insight": "get_insight",
  "insights.list_insights": "list_insights",
  "insights.update_insight": "update_insight",
  "insights.create_insight_group": "create_insight_group",
  "insights.get_insight_group": "get_insight_group",
  "insights.assign_insight_to_group": "assign_insight_to_group",
  // Scheduled Events
  "scheduled_events.schedule_call": "schedule_call",
  "scheduled_events.schedule_sms": "schedule_sms",
  "scheduled_events.get_scheduled_event": "get_scheduled_event",
  "scheduled_events.cancel_scheduled_event": "cancel_scheduled_event",
  // Conversations
  "conversations.list_conversations": "list_conversations",
  "conversations.get_conversation": "get_conversation",
  "conversations.get_conversation_messages": "get_conversation_messages",
  "conversations.get_conversation_insights": "get_conversation_insights",
  // STT / TTS / Embeddings
  "stt.transcribe_audio": "transcribe_audio",
  "tts.text_to_speech": "text_to_speech",
  "embeddings.generate_embeddings": "generate_embeddings",
  // IoT (expanded)
  "iot.get_sim_card_group": "get_sim_card_group",
  "iot.get_sim_card_data_usage": "get_sim_card_data_usage",
  // Billing (expanded)
  "billing.list_invoices": "list_invoices",
  "billing.get_invoice": "get_invoice",
  // TeXML Applications
  "texml.list_texml_applications": "list_texml_applications",
  "texml.create_texml_application": "create_texml_application",
  "texml.get_texml_application": "get_texml_application",
  "texml.update_texml_application": "update_texml_application",
  "texml.delete_texml_application": "delete_texml_application",
  // Push Credentials
  "push_credentials.list_push_credentials": "list_push_credentials",
  "push_credentials.create_push_credential": "create_push_credential",
  "push_credentials.get_push_credential": "get_push_credential",
  "push_credentials.delete_push_credential": "delete_push_credential",
  // MCP Servers
  "mcp_servers.list_mcp_servers": "list_mcp_servers",
  "mcp_servers.create_mcp_server": "create_mcp_server",
  "mcp_servers.get_mcp_server": "get_mcp_server",
  "mcp_servers.update_mcp_server": "update_mcp_server",
  "mcp_servers.delete_mcp_server": "delete_mcp_server",
  // Call Control
  "call_control.list_call_control_applications": "list_call_control_applications",
  "call_control.create_call_control_application": "create_call_control_application",
  "call_control.get_call_control_application": "get_call_control_application",
  "call_control.delete_call_control_application": "delete_call_control_application",
  // Recordings
  "recordings.list_recordings": "list_recordings",
  "recordings.get_recording": "get_recording",
  // Reporting
  "reporting.create_usage_report": "create_usage_report",
  "reporting.get_usage_report": "get_usage_report",
  "reporting.list_detail_records": "list_detail_records",
  // Global IPs
  "global_ips.list_global_ips": "list_global_ips",
  "global_ips.create_global_ip": "create_global_ip",
  "global_ips.delete_global_ip": "delete_global_ip",
  // IoT (SIM orders, PWG)
  "iot.list_sim_card_orders": "list_sim_card_orders",
  "iot.create_sim_card_order": "create_sim_card_order",
  "iot.list_private_wireless_gateways": "list_private_wireless_gateways",
  "iot.create_private_wireless_gateway": "create_private_wireless_gateway",
  "iot.delete_private_wireless_gateway": "delete_private_wireless_gateway",
  // External Connections
  "external_connections.list_external_connections": "list_external_connections",
  "external_connections.create_external_connection": "create_external_connection",
  "external_connections.delete_external_connection": "delete_external_connection",
  // Voice (clones, designs)
  "voice.list_voice_clones": "list_voice_clones",
  "voice.get_voice_clone": "get_voice_clone",
  "voice.create_voice_clone": "create_voice_clone",
  "voice.list_voice_designs": "list_voice_designs",
  "voice.create_voice_design": "create_voice_design",
  "voice.get_voice_design": "get_voice_design",
  // Toll-Free Verification
  "messaging.list_toll_free_verifications": "list_toll_free_verifications",
  "messaging.create_toll_free_verification": "create_toll_free_verification",
  // Audit Logs
  "account.list_audit_events": "list_audit_events",
  // WhatsApp
  "whatsapp.send_whatsapp_message": "send_whatsapp_message",
  "whatsapp.list_whatsapp_business_accounts": "list_whatsapp_business_accounts",
  "whatsapp.list_whatsapp_templates": "list_whatsapp_templates",
  "whatsapp.create_whatsapp_template": "create_whatsapp_template",
  "whatsapp.get_whatsapp_template": "get_whatsapp_template",
  "whatsapp.list_whatsapp_phone_numbers": "list_whatsapp_phone_numbers",
  "whatsapp.get_whatsapp_business_profile": "get_whatsapp_business_profile",
};
