# Telnyx AI

A message was sent. Was it delivered? A phone number is portable. Has it moved? A call started. Was it answered? These ten guides help developers tell similar Telnyx events and settings apart, spot missing evidence and decide what to check next.

## Getting started

Ask a question about a Telnyx integration or choose a guide below. Start with the fictional examples included in each guide. The seven telecom guides include notes for curl, Python, JavaScript, Go, Java and Ruby. The three AI guides use sample data to explain how to compare settings and interpret results.

For a local Claude Code install, open the unpacked marketplace root containing `.claude-plugin/marketplace.json` for `telnyx-directory`, then run:

```text
/plugin install telnyx-ai --marketplace ./
```

## Try these examples

1. **assistant-diff:** Compare the bundled Telnyx AI Assistant snapshots. Which settings changed and which are unknown?
2. **conversation-quality:** In the Telnyx quality sample, how many records failed, how many have a latency measurement and how many were slow?
3. **embedding-status:** My Telnyx knowledge base indexing task shows partial_success. What does that tell me and what should I check next?
4. **telnyx-messaging:** My Telnyx SMS reached message.sent but there is no final event. Can I count it as delivered?
5. **telnyx-whatsapp:** My Telnyx WhatsApp template was approved but the sender cannot use it. Which account and language checks matter?
6. **telnyx-verify:** A Telnyx Verify text was delivered. Does that prove the user passed the challenge?
7. **telnyx-numbers:** A ported number is active in the correct Telnyx account inventory but has no purchase order. Is it allocated to that account?
8. **telnyx-porting-in:** Telnyx says my number is portable. Does that mean the port is complete?
9. **telnyx-sip:** A Telnyx SIP connection has the expected name. How do I tell if it is the correct trunk and connection type?
10. **telnyx-voice:** A Telnyx call leg has an initiation event and a hangup but no answer event. Can I count it as answered?

## What to expect

In the assistant example the model changed, the timeout stayed the same and the tags cannot be compared. The quality example has one failed record and two measured latencies, one above the threshold. Partial indexing calls for a check of individual file outcomes. A sent message is not a delivery confirmation, and delivery is not proof of successful verification.

## Data and limits

No Telnyx login is needed. These guides use fictional inputs only. They do not connect to an account, send messages, place calls, join meetings, generate media or change settings. Do not provide credentials, phone numbers, private configurations, real conversations or customer data. The plugin has no independent telemetry or data retention. Claude's own settings and policies still apply.

If Claude picks the wrong guide, specify its name and the symptom. If a result is unknown, check the sample for a missing field or a mismatch in units. Example flags describe local checks, not request parameters.

[Support](https://support.telnyx.com) · [Privacy](https://telnyx.com/privacy-policy) · [Terms](https://telnyx.com/terms-and-conditions-of-service)

Report security issues privately to security@telnyx.com.
