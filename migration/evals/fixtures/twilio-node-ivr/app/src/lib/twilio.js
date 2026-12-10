import twilio from 'twilio';

export const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

export function requireTwilioSignature(req, res, next) {
  const signature = req.header('X-Twilio-Signature');
  const url = `${process.env.PUBLIC_BASE_URL}${req.originalUrl}`;
  if (!twilio.validateRequest(process.env.TWILIO_AUTH_TOKEN, signature, url, req.body)) {
    return res.status(403).send('Invalid signature');
  }
  next();
}
