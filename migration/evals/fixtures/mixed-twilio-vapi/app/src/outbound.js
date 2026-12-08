import { VapiClient } from '@vapi-ai/server-sdk';

const vapi = new VapiClient({ token: process.env.VAPI_API_KEY });

export async function remindAppointment(customerNumber, appointment) {
  return vapi.calls.create({
    phoneNumberId: process.env.VAPI_PHONE_NUMBER_ID,
    customer: { number: customerNumber },
    assistant: {
      firstMessage: `Hi, this is Acme Dental calling about your appointment on ${appointment.date}.`,
      model: {
        provider: 'openai',
        model: 'gpt-4o',
        messages: [{ role: 'system', content: 'You confirm or reschedule dental appointments. Be brief.' }],
        tools: [{ type: 'function', function: { name: 'reschedule', parameters: { type: 'object', properties: { date: { type: 'string' } } } }, server: { url: `${process.env.PUBLIC_BASE_URL}/vapi/tools` } }],
      },
      voice: { provider: '11labs', voiceId: 'rachel' },
      transcriber: { provider: 'deepgram', model: 'nova-2' },
      endCallFunctionEnabled: true,
    },
  });
}
