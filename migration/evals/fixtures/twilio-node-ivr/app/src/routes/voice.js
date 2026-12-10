import { Router } from 'express';
import twilio from 'twilio';
import { requireTwilioSignature } from '../lib/twilio.js';

const { VoiceResponse } = twilio.twiml;
export const voice = Router();
voice.use(requireTwilioSignature);

voice.post('/incoming', (req, res) => {
  const twiml = new VoiceResponse();
  const gather = twiml.gather({
    input: 'dtmf speech',
    numDigits: 1,
    speechTimeout: 'auto',
    hints: 'sales, support',
    action: '/voice/menu',
  });
  gather.say({ voice: 'Polly.Joanna' }, 'Thanks for calling Acme. Press 1 or say sales. Press 2 or say support.');
  twiml.redirect('/voice/incoming');
  res.type('text/xml').send(twiml.toString());
});

voice.post('/menu', (req, res) => {
  const choice = req.body.Digits || (req.body.SpeechResult || '').toLowerCase();
  const twiml = new VoiceResponse();
  if (choice === '1' || choice.includes('sales')) {
    const dial = twiml.dial({ timeout: 20, action: '/voice/voicemail', callerId: req.body.To });
    dial.number(process.env.SALES_NUMBER);
  } else if (choice === '2' || choice.includes('support')) {
    const dial = twiml.dial({ timeout: 20, action: '/voice/voicemail', record: 'record-from-answer-dual' });
    dial.number(process.env.SUPPORT_NUMBER);
  } else {
    twiml.say('Sorry, I did not catch that.');
    twiml.redirect('/voice/incoming');
  }
  res.type('text/xml').send(twiml.toString());
});

voice.post('/voicemail', (req, res) => {
  const twiml = new VoiceResponse();
  if (req.body.DialCallStatus === 'completed') {
    twiml.hangup();
  } else {
    twiml.say('Please leave a message after the tone.');
    twiml.record({ maxLength: 120, playBeep: true, recordingStatusCallback: '/voice/recording-ready' });
  }
  res.type('text/xml').send(twiml.toString());
});

voice.post('/recording-ready', (req, res) => {
  console.log('voicemail', req.body.RecordingSid, req.body.RecordingUrl, req.body.RecordingDuration);
  res.sendStatus(204);
});
