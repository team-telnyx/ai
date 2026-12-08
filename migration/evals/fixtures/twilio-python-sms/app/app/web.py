from flask import Flask, request
from twilio.twiml.messaging_response import MessagingResponse

from . import store

app = Flask(__name__)


@app.post("/sms/inbound")
def inbound():
    sender = request.form["From"]
    body = request.form.get("Body", "").strip().upper()
    reply = MessagingResponse()
    if body in {"STOP", "UNSUBSCRIBE"}:
        store.opt_out(sender)
        return str(reply)
    if body == "STATUS":
        reply.message(store.latest_order_status(sender))
    else:
        reply.message("Reply STATUS for your latest order, or STOP to opt out.")
    return str(reply)


@app.post("/sms/status")
def status():
    sid = request.form["MessageSid"]
    state = request.form["MessageStatus"]
    if state in {"failed", "undelivered"}:
        store.mark_failed(sid, request.form.get("ErrorCode"))
    elif state == "delivered":
        store.mark_delivered(sid)
    return ("", 204)
