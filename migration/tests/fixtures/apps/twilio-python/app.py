import os

from twilio.rest import Client

client = Client(os.environ["TWILIO_ACCOUNT_SID"], os.getenv("TWILIO_AUTH_TOKEN"))


def send(to: str, body: str) -> None:
    client.messages.create(to=to, from_=os.environ.get("TWILIO_NUMBER"), body=body)
