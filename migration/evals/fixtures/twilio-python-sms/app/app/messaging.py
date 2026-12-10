import os

from twilio.rest import Client

client = Client(os.environ["TWILIO_ACCOUNT_SID"], os.environ["TWILIO_AUTH_TOKEN"])
MESSAGING_SERVICE_SID = os.environ["TWILIO_MESSAGING_SERVICE_SID"]


def send_order_update(to: str, order_id: str, image_url: str | None = None) -> str:
    message = client.messages.create(
        to=to,
        messaging_service_sid=MESSAGING_SERVICE_SID,
        body=f"Your order {order_id} has shipped.",
        media_url=[image_url] if image_url else None,
        status_callback=f"{os.environ['PUBLIC_BASE_URL']}/sms/status",
    )
    return message.sid
