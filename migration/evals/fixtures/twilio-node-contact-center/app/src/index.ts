import Fastify from 'fastify';
import formbody from '@fastify/formbody';
import twilio from 'twilio';

const client = twilio(process.env.TWILIO_API_KEY, process.env.TWILIO_API_SECRET, {
  accountSid: process.env.TWILIO_ACCOUNT_SID,
});
const app = Fastify();
await app.register(formbody);

// Callers wait in the "support" queue with hold music.
app.post('/calls/inbound', async (_req, reply) => {
  const twiml = new twilio.twiml.VoiceResponse();
  twiml.say('All agents are busy. Please hold.');
  twiml.enqueue({ waitUrl: '/calls/hold-music', action: '/calls/left-queue' }, 'support');
  reply.type('text/xml').send(twiml.toString());
});

// An agent's phone dials this to take the next caller.
app.post('/calls/agent-ready', async (_req, reply) => {
  const twiml = new twilio.twiml.VoiceResponse();
  const dial = twiml.dial();
  dial.queue({ url: '/calls/whisper' }, 'support');
  reply.type('text/xml').send(twiml.toString());
});

// Supervisors open a moderated team huddle.
app.post('/calls/huddle', async (req, reply) => {
  const twiml = new twilio.twiml.VoiceResponse();
  const dial = twiml.dial();
  dial.conference(
    {
      startConferenceOnEnter: req.body.role === 'supervisor',
      endConferenceOnExit: req.body.role === 'supervisor',
      record: 'record-from-start',
      waitUrl: 'http://twimlets.com/holdmusic?Bucket=com.twilio.music.classical',
    },
    'team-huddle',
  );
  reply.type('text/xml').send(twiml.toString());
});

// Proactive callbacks for customers who left the queue.
export async function callBack(customer: string) {
  return client.calls.create({
    to: customer,
    from: process.env.TWILIO_CALLER_ID!,
    url: `${process.env.PUBLIC_BASE_URL}/calls/inbound`,
    machineDetection: 'DetectMessageEnd',
    asyncAmd: true,
    timeout: 25,
  });
}

app.listen({ port: Number(process.env.PORT ?? 3000) });
