import express from 'express';
import twilio from 'twilio';
import { WebSocketServer } from 'ws';

const app = express();
app.use(express.urlencoded({ extended: false }));

// Front desk line: stream caller audio to our own transcription + LLM pipeline.
app.post('/twilio/voice', twilio.webhook({ validate: true }), (_req, res) => {
  const twiml = new twilio.twiml.VoiceResponse();
  const connect = twiml.connect();
  connect.stream({ url: `wss://${process.env.PUBLIC_HOST}/media`, track: 'inbound_track' });
  res.type('text/xml').send(twiml.toString());
});

const wss = new WebSocketServer({ noServer: true });
wss.on('connection', (socket) => {
  socket.on('message', (raw) => {
    const event = JSON.parse(raw);
    if (event.event === 'media') {
      const mulaw = Buffer.from(event.media.payload, 'base64');
      // forward to speech-to-text
    }
  });
});

app.post('/vapi/tools', express.json(), (req, res) => {
  if (req.get('x-vapi-secret') !== process.env.VAPI_SERVER_SECRET) return res.sendStatus(401);
  const call = req.body.message.toolCalls[0];
  res.json({ results: [{ toolCallId: call.id, result: 'Rescheduled.' }] });
});

export default app;
