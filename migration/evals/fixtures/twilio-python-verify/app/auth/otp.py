import os

from fastapi import APIRouter, HTTPException
from twilio.rest import Client

router = APIRouter()
client = Client(os.getenv("TWILIO_ACCOUNT_SID"), os.getenv("TWILIO_AUTH_TOKEN"))
VERIFY_SID = os.getenv("TWILIO_VERIFY_SERVICE_SID")


@router.post("/otp/start")
def start(phone: str, channel: str = "sms"):
    lookup = client.lookups.v2.phone_numbers(phone).fetch(fields="line_type_intelligence")
    if lookup.line_type_intelligence and lookup.line_type_intelligence.get("type") == "voip":
        raise HTTPException(400, "VoIP numbers are not allowed")
    client.verify.v2.services(VERIFY_SID).verifications.create(to=phone, channel=channel, locale="en")
    return {"sent": True}


@router.post("/otp/check")
def check(phone: str, code: str):
    result = client.verify.v2.services(VERIFY_SID).verification_checks.create(to=phone, code=code)
    if result.status != "approved":
        raise HTTPException(401, "Invalid code")
    return {"verified": True}
