const express = require('express');
const twilio = require('twilio');

const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
const app = express();

app.post('/voice', twilio.webhook(), (req, res) => {
  const response = new twilio.twiml.VoiceResponse();
  const gather = response.gather({ input: 'speech dtmf', speechTimeout: 'auto', action: '/menu' });
  gather.say('Press 1 for sales.');
  res.type('text/xml').send(response.toString());
});

app.post('/sms', async (req, res) => {
  const signature = req.get('X-Twilio-Signature');
  await client.messages.create({ to: req.body.From, from: process.env.TWILIO_NUMBER, body: 'Thanks!' });
  res.sendStatus(204);
});

app.listen(process.env.PORT || 3000);
