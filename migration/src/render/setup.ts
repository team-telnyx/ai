import type { Plan } from '../plan.js';
import { Doc } from './document.js';

/**
 * SETUP.md: the Telnyx configuration resources a migration needs, as `telnyx` CLI commands. Every
 * command creates free, reversible configuration. Numbers, porting and registrations cost money or
 * are regulatory, so they are listed for a person instead.
 *
 * Flags were checked against telnyx CLI 0.32.0 (`telnyx <resource> create --help`); object flags
 * such as --outbound take a YAML mapping.
 */

export type Resource = 'ovp' | 'texml' | 'call_control' | 'credential_connection' | 'telephony_credential' | 'messaging_profile' | 'verify_profile';

const TEXML_FLOWS = new Set([
  'voice.outbound.call', 'voice.inbound.ivr', 'voice.inbound.forward', 'voice.queue',
  'voice.conference', 'voice.recording', 'voice.transcription',
]);
const MESSAGING_FLOWS = new Set(['msg.outbound.sms', 'msg.inbound.sms', 'msg.status']);

/** Resources a flow type needs before its first test call or message. */
export function resourcesFor(flowIds: string[]): Resource[] {
  const needed = new Set<Resource>();
  for (const id of flowIds) {
    if (TEXML_FLOWS.has(id)) needed.add('ovp').add('texml');
    if (id === 'voice.media_stream') needed.add('ovp').add('call_control');
    if (id === 'voice.webrtc_client') needed.add('ovp').add('credential_connection').add('telephony_credential');
    if (MESSAGING_FLOWS.has(id)) needed.add('messaging_profile');
    if (id === 'verify.otp') needed.add('verify_profile');
  }
  const order: Resource[] = ['ovp', 'texml', 'call_control', 'credential_connection', 'telephony_credential', 'messaging_profile', 'verify_profile'];
  return order.filter((r) => needed.has(r));
}

/** Webhook URLs, each set in full by the person to the route their migrated app serves. */
const URLS: Record<string, string> = {
  VOICE_URL: 'answers inbound calls (the route your old voice webhook used)',
  VOICE_STATUS_URL: 'call status callbacks',
  CALL_EVENTS_URL: 'Call Control events',
  MESSAGING_WEBHOOK_URL: 'inbound messages and delivery status',
  VERIFY_WEBHOOK_URL: 'Verify events',
};

/** command ends with the create; then runs after it (in apply mode, after its undo is recorded). */
const STEPS: Record<Resource, { title: string; command: string[]; then?: string[]; env?: string[]; urls?: string[]; undo: string }> = {
  ovp: {
    title: 'Outbound Voice Profile (which countries outbound calls may reach)',
    command: [
      'OVP_ID=$(telnyx outbound-voice-profiles create --name "$PREFIX-outbound" \\',
      '  --whitelisted-destination "$COUNTRY" --transform data.id -r)',
    ],
    env: ['TELNYX_OUTBOUND_VOICE_PROFILE_ID=$OVP_ID'],
    undo: 'telnyx outbound-voice-profiles delete --id "$OVP_ID"',
  },
  texml: {
    title: 'TeXML application (receives your call webhooks; numbers are assigned to it later)',
    command: [
      'TEXML_APP_ID=$(telnyx texml-applications create --friendly-name "$PREFIX-texml" \\',
      '  --voice-url "$VOICE_URL" --status-callback "$VOICE_STATUS_URL" \\',
      '  --outbound "{outbound_voice_profile_id: $OVP_ID}" --transform data.id -r)',
    ],
    env: ['TELNYX_TEXML_APP_ID=$TEXML_APP_ID'],
    urls: ['VOICE_URL', 'VOICE_STATUS_URL'],
    undo: 'telnyx texml-applications delete --id "$TEXML_APP_ID"',
  },
  call_control: {
    title: 'Call Control application (for media streaming)',
    command: [
      'CALL_CONTROL_APP_ID=$(telnyx call-control-applications create --application-name "$PREFIX-call-control" \\',
      '  --webhook-event-url "$CALL_EVENTS_URL" \\',
      '  --outbound "{outbound_voice_profile_id: $OVP_ID}" --transform data.id -r)',
    ],
    env: ['TELNYX_CALL_CONTROL_APP_ID=$CALL_CONTROL_APP_ID'],
    urls: ['CALL_EVENTS_URL'],
    undo: 'telnyx call-control-applications delete --id "$CALL_CONTROL_APP_ID"',
  },
  credential_connection: {
    title: "Credential Connection for WebRTC clients (sip_uri_calling_preference internal, so your apps can dial clients)",
    command: [
      'SIP_USER="${PREFIX//[^a-zA-Z0-9]/}$(openssl rand -hex 4)"',
      'CREDENTIAL_CONNECTION_ID=$(telnyx credential-connections create --connection-name "$PREFIX-webrtc" \\',
      '  --user-name "$SIP_USER" --password "$(openssl rand -hex 16)" --sip-uri-calling-preference internal \\',
      '  --outbound "{outbound_voice_profile_id: $OVP_ID}" --transform data.id -r)',
    ],
    env: [],
    undo: 'telnyx credential-connections delete --id "$CREDENTIAL_CONNECTION_ID"',
  },
  telephony_credential: {
    title: 'One telephony credential to test with (create one per app user in production)',
    command: [
      'TELEPHONY_CREDENTIAL_ID=$(telnyx telephony-credentials create --connection-id "$CREDENTIAL_CONNECTION_ID" \\',
      '  --name "$PREFIX-test-user" --transform data.id -r)',
    ],
    then: ['SIP_USERNAME=$(telnyx telephony-credentials retrieve --id "$TELEPHONY_CREDENTIAL_ID" --transform data.sip_username -r)'],
    env: ['TELNYX_TELEPHONY_CREDENTIAL_ID=$TELEPHONY_CREDENTIAL_ID', 'TELNYX_SIP_USERNAME=$SIP_USERNAME'],
    undo: 'telnyx telephony-credentials delete --id "$TELEPHONY_CREDENTIAL_ID"',
  },
  messaging_profile: {
    title: 'Messaging profile (sending rules and the webhook for inbound messages and delivery status)',
    command: [
      'MESSAGING_PROFILE_ID=$(telnyx messaging-profiles create --name "$PREFIX-messaging" \\',
      '  --whitelisted-destination "$COUNTRY" --webhook-url "$MESSAGING_WEBHOOK_URL" --transform data.id -r)',
    ],
    env: ['TELNYX_MESSAGING_PROFILE_ID=$MESSAGING_PROFILE_ID'],
    urls: ['MESSAGING_WEBHOOK_URL'],
    undo: 'telnyx messaging-profiles delete --messaging-profile-id "$MESSAGING_PROFILE_ID"',
  },
  verify_profile: {
    title: 'Verify profile (SMS one-time codes; add call or WhatsApp settings if your flow uses them)',
    command: [
      'VERIFY_PROFILE_ID=$(telnyx verify-profiles create --name "$PREFIX-verify" --sms "{}" \\',
      '  --webhook-url "$VERIFY_WEBHOOK_URL" --transform data.id -r)',
    ],
    env: ['TELNYX_VERIFY_PROFILE_ID=$VERIFY_PROFILE_ID'],
    urls: ['VERIFY_WEBHOOK_URL'],
    undo: 'telnyx verify-profiles delete --verify-profile-id "$VERIFY_PROFILE_ID"',
  },
};

/** Steps that cost money, are regulatory, or need choices only a person can make. */
function manualSteps(flowIds: Set<string>): string[] {
  const steps = ['Buy or port the phone numbers you will use, then assign each to the application or profile above. Numbers cost money and porting takes days to weeks.'];
  if ([...flowIds].some((id) => id.startsWith('msg.'))) {
    steps.push('Register your messaging use case (10DLC brand and campaign, or toll-free verification) before sending to US numbers. Carriers filter unregistered traffic.');
  }
  if (flowIds.has('msg.whatsapp')) steps.push('Connect a WhatsApp Business Account in the Telnyx Portal; WABA onboarding is done there, not with these commands.');
  if (flowIds.has('voice.sip_trunking')) steps.push('Create the SIP connection for your PBX or carrier. Choose credential, IP or FQDN authentication to match your equipment.');
  if (flowIds.has('voice.ai_agent')) steps.push('Create or import the AI assistant (the telnyx-import-vapi, -retell and -elevenlabs skills cover imports).');
  return steps;
}

/** Flow types the plan migrates (implicit platform tasks left out). */
export function setupFlowIds(plan: Plan): string[] {
  return plan.tasks.filter((t) => !t.implicit).map((t) => t.flow.id);
}

/** The webhook URL variables these resources need, each with what it receives. */
export function setupUrls(resources: Resource[]): { name: string; purpose: string }[] {
  return [...new Set(resources.flatMap((r) => STEPS[r].urls ?? []))].map((name) => ({ name, purpose: URLS[name] }));
}

export function setupTitle(resource: Resource): string {
  return STEPS[resource].title;
}

/**
 * The bash script that creates the resources. "document" is SETUP.md's: values set at the top, with
 * placeholders it refuses. "apply" is what `telnyx-migrate setup --apply` runs: PREFIX, COUNTRY and
 * the URLs come from the environment, and each result is printed as a tagged line (ENV: for .env,
 * UNDO: for its delete command) so that a run that fails partway can still be undone.
 */
export function setupScript(resources: Resource[], mode: 'document' | 'apply'): string[] {
  const urls = setupUrls(resources).map((u) => u.name);
  const script = ['set -euo pipefail', ': "${TELNYX_API_KEY:?Set TELNYX_API_KEY first}"'];
  if (mode === 'document') {
    script.push(
      'PREFIX="migration"                               # name prefix for the new resources',
      'COUNTRY="US"                                     # ISO country your calls and messages go to',
    );
    // Full URLs rather than one base: each must be the route the migrated handler actually serves.
    if (urls.length > 0) script.push('# Set each to the full URL of the route your app serves for it:');
    // At least one space before "#": a comment glued to the value would be read as part of a command.
    for (const name of urls) script.push(`${`${name}="https://example.com/CHANGE-ME"`.padEnd(54)} # ${URLS[name]}`);
  } else {
    for (const name of ['PREFIX', 'COUNTRY', ...urls]) script.push(`: "\${${name}:?Set ${name} first}"`);
  }
  for (const name of urls) script.push(`case "$${name}" in *CHANGE-ME*) echo "Set ${name} first" >&2; exit 1;; esac`);
  script.push('');
  const envLines = (resource: Resource) => STEPS[resource].env ?? [];
  for (const resource of resources) {
    script.push(`# ${STEPS[resource].title}`, ...STEPS[resource].command);
    // Recorded as soon as the create succeeds, so a later failing step can't lose it.
    if (mode === 'apply') script.push(`echo "UNDO:${STEPS[resource].undo.replace(/"/g, '\\"')}"`);
    script.push(...(STEPS[resource].then ?? []));
    if (mode === 'apply') for (const line of envLines(resource)) script.push(`echo "ENV:${line}"`);
    script.push('');
  }
  if (mode === 'document') {
    script.push('# Paste these into your .env (never commit it). Names match the snippets in AGENT_PROMPT.md.');
    for (const resource of resources) for (const line of envLines(resource)) script.push(`echo "${line}"`);
  }
  // The snippets read TELNYX_CONNECTION_ID for the WebRTC credential connection and for number routing.
  const connection = resources.includes('credential_connection') ? '$CREDENTIAL_CONNECTION_ID'
    : resources.includes('texml') ? '$TEXML_APP_ID' : resources.includes('call_control') ? '$CALL_CONTROL_APP_ID' : undefined;
  if (connection) script.push(`echo "${mode === 'apply' ? 'ENV:' : ''}TELNYX_CONNECTION_ID=${connection}"`);
  if (connection === '$CREDENTIAL_CONNECTION_ID' && (resources.includes('texml') || resources.includes('call_control'))) {
    script.push('# TELNYX_CONNECTION_ID is the WebRTC credential connection. Route inbound numbers to the application', '# (TELNYX_TEXML_APP_ID or TELNYX_CALL_CONTROL_APP_ID), which dials clients at sip:<sip_username>@sip.telnyx.com.');
  }
  return script;
}

export function buildSetup(plan: Plan): Doc | undefined {
  const flowIds = setupFlowIds(plan);
  const resources = resourcesFor(flowIds);
  if (resources.length === 0) return undefined;
  const doc = new Doc();
  doc.heading(1, 'Telnyx setup');
  doc.paragraph(
    'The commands below create the Telnyx configuration this migration needs, so you can place a first test call or send a first message as soon as the code is ready. ' +
      'Each one is free and can be deleted again. Nothing here buys numbers, starts porting or registers campaigns: those are listed under "Needs a person".',
  );
  doc.paragraph(
    'Requires the `telnyx` CLI (a release binary from https://github.com/team-telnyx/telnyx-cli, or `go install github.com/team-telnyx/telnyx-cli/cmd/telnyx@latest`), `openssl`, and a Telnyx API key in `TELNYX_API_KEY`. Set the values at the top first, including each webhook URL to the route your migrated code serves; the script stops if one is left as CHANGE-ME.',
  );
  const variables = ['PREFIX', 'COUNTRY', ...setupUrls(resources).map((u) => u.name)].map((n) => `\`${n}\``).join(', ');
  doc.paragraph(
    `Or let \`telnyx-migrate setup\` run it for you. On its own it lists what it would create; with \`--apply\` it creates it, writes the IDs to \`telnyx.env\` next to this file, and writes \`telnyx-undo.sh\` to delete it again. It reads ${variables} from the environment.`,
  );
  doc.code('bash', setupScript(resources, 'document').join('\n'));

  doc.heading(2, 'Needs a person');
  doc.list(manualSteps(new Set(flowIds)), true);

  doc.heading(2, 'Undo');
  doc.paragraph('Run these in the same shell to delete what the script created, newest first:');
  doc.code('bash', resources.slice().reverse().map((r) => STEPS[r].undo).join('\n'));
  return doc;
}
